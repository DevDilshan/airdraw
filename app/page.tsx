"use client";

import { useEffect, useRef, useCallback, useState } from "react";
import {
  HandTracker,
  createWebcamStream,
  type HandFrameResult,
} from "@/components/HandTracker";
import {
  drawFrame,
  findNearestStroke,
  translateStroke,
  type Stroke,
} from "@/components/CanvasDraw";
import { detectGesture, landmarkToCanvas, LM } from "@/utils/gesture";
import { spawnSparks, updateSparks, type SparkParticle } from "@/utils/particles";

function cloneStrokes(strokes: Stroke[]): Stroke[] {
  return strokes.map((s) => ({
    id: s.id,
    points: s.points.map((p) => ({ ...p })),
  }));
}

export default function Home() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const currentStrokeRef = useRef<Stroke | null>(null);
  const particlesRef = useRef<SparkParticle[]>([]);
  const undoStackRef = useRef<Stroke[][]>([]);

  const grabRef = useRef<{
    stroke: Stroke;
    lastX: number;
    lastY: number;
  } | null>(null);

  const prevModeRef = useRef<"idle" | "draw" | "grab">("idle");

  const [bootError, setBootError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [sessionLive, setSessionLive] = useState(false);
  const captureRef = useRef<(() => Promise<void>) | null>(null);

  const pushUndo = useCallback(() => {
    undoStackRef.current.push(cloneStrokes(strokesRef.current));
  }, []);

  const clearCanvas = useCallback(() => {
    pushUndo();
    strokesRef.current = [];
    currentStrokeRef.current = null;
    grabRef.current = null;
    particlesRef.current = [];
  }, [pushUndo]);

  const undo = useCallback(() => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    const prev = stack.pop()!;
    strokesRef.current = prev;
    currentStrokeRef.current = null;
    grabRef.current = null;
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setBootError("Could not create 2D canvas context.");
      return;
    }

    let raf = 0;
    let disposed = false;
    let tracker = new HandTracker();

    const fitCanvas = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    fitCanvas();
    window.addEventListener("resize", fitCanvas);

    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = performance.now();
      const w = window.innerWidth;
      const h = window.innerHeight;

      const result = tracker.detect(now);
      const landmarks = result?.landmarks ?? null;

      let mode: "idle" | "draw" | "grab" = "idle";
      if (landmarks) {
        mode = detectGesture(landmarks);
      }

      const prev = prevModeRef.current;
      prevModeRef.current = mode;

      const indexTipCanvas = (lm: HandFrameResult["landmarks"]) =>
        landmarkToCanvas(lm[LM.INDEX_TIP]!, w, h, true);

      const pinchMidCanvas = (lm: HandFrameResult["landmarks"]) => {
        const tx = (lm[LM.THUMB_TIP]!.x + lm[LM.INDEX_TIP]!.x) / 2;
        const ty = (lm[LM.THUMB_TIP]!.y + lm[LM.INDEX_TIP]!.y) / 2;
        return landmarkToCanvas({ x: tx, y: ty }, w, h, true);
      };

      if (!landmarks) {
        if (currentStrokeRef.current && currentStrokeRef.current.points.length >= 2) {
          pushUndo();
          strokesRef.current.push(currentStrokeRef.current);
        }
        currentStrokeRef.current = null;
        grabRef.current = null;
      } else if (mode === "grab") {
        if (prev !== "grab") {
          if (prev === "draw" && currentStrokeRef.current) {
            const cs = currentStrokeRef.current;
            if (cs.points.length >= 2) {
              pushUndo();
              strokesRef.current.push(cs);
            }
            currentStrokeRef.current = null;
          }
        }
        const mid = pinchMidCanvas(landmarks);
        if (grabRef.current) {
          const g = grabRef.current;
          const dx = mid.x - g.lastX;
          const dy = mid.y - g.lastY;
          translateStroke(g.stroke, dx, dy);
          g.lastX = mid.x;
          g.lastY = mid.y;
        } else {
          const pick = findNearestStroke(
            mid.x,
            mid.y,
            strokesRef.current,
            90 * 90
          );
          if (pick) {
            grabRef.current = {
              stroke: pick,
              lastX: mid.x,
              lastY: mid.y,
            };
          }
        }
      } else if (mode === "draw") {
        grabRef.current = null;
        const tip = indexTipCanvas(landmarks);
        if (prev !== "draw") {
          currentStrokeRef.current = {
            id: crypto.randomUUID(),
            points: [{ x: tip.x, y: tip.y }],
          };
        } else {
          const cur = currentStrokeRef.current;
          if (cur) {
            const last = cur.points[cur.points.length - 1]!;
            const dx = tip.x - last.x;
            const dy = tip.y - last.y;
            if (dx * dx + dy * dy > 9) {
              cur.points.push({ x: tip.x, y: tip.y });
            }
          }
        }
        spawnSparks(particlesRef.current, tip.x, tip.y, 4, 400);
      } else {
        grabRef.current = null;
        if (prev === "draw" && currentStrokeRef.current) {
          const cs = currentStrokeRef.current;
          if (cs.points.length >= 2) {
            pushUndo();
            strokesRef.current.push(cs);
          }
          currentStrokeRef.current = null;
        }
      }

      updateSparks(particlesRef.current);

      const strokesForDraw = currentStrokeRef.current
        ? [...strokesRef.current, currentStrokeRef.current]
        : strokesRef.current;

      drawFrame(
        ctx,
        w,
        h,
        strokesForDraw,
        particlesRef.current,
        landmarks,
        true
      );
    };

    const runCapture = async () => {
      if (disposed) return;
      setBootError(null);
      setIsStarting(true);
      setSessionLive(false);
      try {
        if (!window.isSecureContext) {
          throw new Error(
            "Camera needs a secure context. Use https:// or http://localhost (not a raw IP or file://)."
          );
        }
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error(
            "No camera API in this context. Use a normal browser tab with HTTPS or localhost."
          );
        }

        cancelAnimationFrame(raf);
        raf = 0;
        const prevStream = video.srcObject as MediaStream | null;
        prevStream?.getTracks().forEach((t) => t.stop());
        video.srcObject = null;
        tracker.dispose();
        tracker = new HandTracker();

        // Camera permission first — don’t hide it behind MediaPipe model download.
        const stream = await createWebcamStream();
        if (disposed) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        video.srcObject = stream;
        video.playsInline = true;
        video.muted = true;
        await video.play();

        await tracker.init();
        if (disposed) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        tracker.setVideo(video);
        raf = requestAnimationFrame(loop);
        setSessionLive(true);
      } catch (e) {
        const msg =
          e instanceof Error ? e.message : "Could not start camera or hand tracking.";
        console.error(e);
        setBootError(msg);
        setSessionLive(false);
      } finally {
        if (!disposed) setIsStarting(false);
      }
    };

    captureRef.current = runCapture;

    return () => {
      disposed = true;
      captureRef.current = null;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fitCanvas);
      const s = video.srcObject as MediaStream | null;
      s?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      tracker.dispose();
    };
  }, [pushUndo]);

  const startFromUserGesture = useCallback(() => {
    void captureRef.current?.();
  }, []);

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#050508]">
      <video
        ref={videoRef}
        className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-0"
        muted
        playsInline
      />
      <canvas
        ref={canvasRef}
        className="fixed inset-0 block h-full w-full touch-none"
      />

      {sessionLive && (
        <div className="pointer-events-none fixed bottom-6 left-6 z-10 max-w-xs space-y-1.5 font-sans text-sm text-cyan-100/85">
          {/* <p className="drop-shadow-[0_0_8px_rgba(34,211,238,0.8)]">
            ☝️ Draw with one finger
          </p>
          <p className="drop-shadow-[0_0_8px_rgba(34,211,238,0.8)]">
            🤏 Pinch to move
          </p> */}
        </div>
      )}

      {!sessionLive && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/85 px-4">
          <div className="max-w-md rounded-xl border border-cyan-500/40 bg-zinc-950/95 p-6 text-center shadow-[0_0_32px_rgba(34,211,238,0.2)]">
            {isStarting && !bootError ? (
              <p className="text-cyan-100">Opening camera and loading hand model…</p>
            ) : bootError ? (
              <>
                <p className="mb-2 font-medium text-cyan-200">Couldn’t start</p>
                <p className="mb-4 text-left text-sm text-zinc-400">{bootError}</p>
                <button
                  type="button"
                  onClick={startFromUserGesture}
                  className="rounded-lg border border-cyan-500/50 bg-cyan-950/50 px-4 py-2 text-sm text-cyan-100 hover:bg-cyan-900/50"
                >
                  Try again
                </button>
              </>
            ) : (
              <>
                <p className="mb-2 text-lg font-medium text-cyan-100">Air Draw</p>
                <p className="mb-4 text-sm text-zinc-400">
                  The camera only turns on after you tap — required on many phones and
                  in Safari. Your browser will then ask for permission.
                </p>
                <button
                  type="button"
                  onClick={startFromUserGesture}
                  className="rounded-lg border border-cyan-500/60 bg-cyan-600/30 px-5 py-2.5 text-sm font-medium text-cyan-50 shadow-[0_0_20px_rgba(34,211,238,0.35)] hover:bg-cyan-500/40"
                >
                  Allow camera &amp; start
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {sessionLive && (
        <div className="fixed right-4 top-4 z-10 flex gap-2">
          <button
            type="button"
            onClick={undo}
            className="pointer-events-auto rounded-lg border border-cyan-500/40 bg-black/50 px-3 py-2 text-sm text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.35)] backdrop-blur-sm transition hover:border-cyan-400/70 hover:bg-cyan-950/40"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={clearCanvas}
            className="pointer-events-auto rounded-lg border border-cyan-500/40 bg-black/50 px-3 py-2 text-sm text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.35)] backdrop-blur-sm transition hover:border-cyan-400/70 hover:bg-cyan-950/40"
          >
            Clear
          </button>
        </div>
      )}
    </main>
  );
}
