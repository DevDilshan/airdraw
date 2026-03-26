import type { HandLandmark } from "@/components/HandTracker";
import type { SparkParticle } from "@/utils/particles";
import { sparkAlpha } from "@/utils/particles";

export type Point = { x: number; y: number };

export type Stroke = {
  id: string;
  points: Point[];
};

/** MediaPipe hand connections for skeleton (same topology as canonical hand). */
const HAND_CONNECTIONS: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
];

const NEON = "#22d3ee";
const NEON_CORE = "#e0fbff";

function smoothStroke(ctx: CanvasRenderingContext2D, points: Point[]): void {
  if (points.length < 2) return;
  const n = points.length;
  ctx.beginPath();
  ctx.moveTo(points[0]!.x, points[0]!.y);
  if (n === 2) {
    ctx.lineTo(points[1]!.x, points[1]!.y);
    return;
  }
  for (let i = 1; i < n - 2; i++) {
    const p = points[i]!;
    const nx = (p.x + points[i + 1]!.x) / 2;
    const ny = (p.y + points[i + 1]!.y) / 2;
    ctx.quadraticCurveTo(p.x, p.y, nx, ny);
  }
  ctx.quadraticCurveTo(
    points[n - 2]!.x,
    points[n - 2]!.y,
    points[n - 1]!.x,
    points[n - 1]!.y
  );
}

export function drawFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  strokes: Stroke[],
  particles: SparkParticle[],
  handLandmarks: HandLandmark[] | null,
  mirror: boolean
): void {
  ctx.clearRect(0, 0, width, height);

  const mapX = (nx: number) => (mirror ? 1 - nx : nx) * width;
  const mapY = (ny: number) => ny * height;

  for (const stroke of strokes) {
    if (stroke.points.length < 2) continue;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.globalAlpha = 0.35;
    ctx.shadowColor = NEON;
    ctx.shadowBlur = 42;
    ctx.strokeStyle = NEON;
    ctx.lineWidth = 14;
    smoothStroke(ctx, stroke.points);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 24;
    ctx.lineWidth = 6;
    smoothStroke(ctx, stroke.points);
    ctx.stroke();
    ctx.shadowBlur = 10;
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = NEON_CORE;
    smoothStroke(ctx, stroke.points);
    ctx.stroke();
    ctx.restore();
  }

  for (const p of particles) {
    const a = sparkAlpha(p);
    if (a <= 0) continue;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = "#fff4a8";
    ctx.shadowColor = "#ffcc00";
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (handLandmarks && handLandmarks.length >= 21) {
    ctx.save();
    ctx.strokeStyle = "rgba(34, 211, 238, 0.65)";
    ctx.lineWidth = 2;
    ctx.shadowColor = NEON;
    ctx.shadowBlur = 6;
    for (const [a, b] of HAND_CONNECTIONS) {
      const la = handLandmarks[a]!;
      const lb = handLandmarks[b]!;
      ctx.beginPath();
      ctx.moveTo(mapX(la.x), mapY(la.y));
      ctx.lineTo(mapX(lb.x), mapY(lb.y));
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(34, 211, 238, 0.95)";
    for (const lm of handLandmarks) {
      ctx.beginPath();
      ctx.arc(mapX(lm.x), mapY(lm.y), 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

export function distanceToStrokeSq(px: number, py: number, stroke: Stroke): number {
  let best = Infinity;
  const pts = stroke.points;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const d2 = distPointSegmentSq(px, py, a.x, a.y, b.x, b.y);
    if (d2 < best) best = d2;
  }
  if (pts.length === 1) {
    const p = pts[0]!;
    const dx = px - p.x;
    const dy = py - p.y;
    best = dx * dx + dy * dy;
  }
  return best;
}

function distPointSegmentSq(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) {
    const ex = px - x1;
    const ey = py - y1;
    return ex * ex + ey * ey;
  }
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const qx = x1 + t * dx;
  const qy = y1 + t * dy;
  const ex = px - qx;
  const ey = py - qy;
  return ex * ex + ey * ey;
}

export function findNearestStroke(
  px: number,
  py: number,
  strokes: Stroke[],
  maxDistSq: number
): Stroke | null {
  let best: Stroke | null = null;
  let bestD = maxDistSq;
  for (const s of strokes) {
    const d = distanceToStrokeSq(px, py, s);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

export function translateStroke(stroke: Stroke, dx: number, dy: number): void {
  for (const p of stroke.points) {
    p.x += dx;
    p.y += dy;
  }
}
