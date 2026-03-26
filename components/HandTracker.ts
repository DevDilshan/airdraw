import {
  FilesetResolver,
  HandLandmarker,
  type NormalizedLandmark,
} from "@mediapipe/tasks-vision";

export type HandLandmark = NormalizedLandmark;

export type HandFrameResult = {
  landmarks: HandLandmark[];
};

const WASM_BASE =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm";
const MODEL_URI =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

export class HandTracker {
  private landmarker: HandLandmarker | null = null;
  private video: HTMLVideoElement | null = null;

  async init(): Promise<void> {
    const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
    const opts = (delegate: "GPU" | "CPU") => ({
      baseOptions: {
        modelAssetPath: MODEL_URI,
        delegate,
      },
      runningMode: "VIDEO" as const,
      numHands: 1,
    });
    try {
      this.landmarker = await HandLandmarker.createFromOptions(
        vision,
        opts("GPU")
      );
    } catch {
      this.landmarker = await HandLandmarker.createFromOptions(
        vision,
        opts("CPU")
      );
    }
  }

  setVideo(video: HTMLVideoElement): void {
    this.video = video;
  }

  /** Call once per frame from the app RAF loop. */
  detect(timestamp: number): HandFrameResult | null {
    if (!this.landmarker || !this.video || this.video.readyState < 2) {
      return null;
    }
    const detection = this.landmarker.detectForVideo(this.video, timestamp);
    const lm = detection.landmarks;
    if (lm && lm.length > 0) {
      return { landmarks: lm[0]! };
    }
    return null;
  }

  dispose(): void {
    this.landmarker?.close();
    this.landmarker = null;
  }
}

export async function createWebcamStream(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: "user",
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
    audio: false,
  });
}
