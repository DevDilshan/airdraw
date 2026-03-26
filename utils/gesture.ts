import type { HandLandmark } from "@/components/HandTracker";

export type GestureMode = "idle" | "draw" | "grab";

const dist2 = (a: HandLandmark, b: HandLandmark) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
};

/** Finger extended if tip is farther from wrist than pip (in 2D image plane). */
function isExtended(
  wrist: HandLandmark,
  pip: HandLandmark,
  tip: HandLandmark,
  factor = 1.08
): boolean {
  const dTip = dist2(wrist, tip);
  const dPip = dist2(wrist, pip);
  return dTip > dPip * factor * factor; // compare squared distances
}

/**
 * MediaPipe hand landmark indices (21 points).
 * https://developers.google.com/mediapipe/solutions/vision/hand_landmarker
 */
export const LM = {
  WRIST: 0,
  THUMB_CMC: 1,
  THUMB_MCP: 2,
  THUMB_IP: 3,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_PIP: 6,
  INDEX_DIP: 7,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  MIDDLE_PIP: 10,
  MIDDLE_DIP: 11,
  MIDDLE_TIP: 12,
  RING_MCP: 13,
  RING_PIP: 14,
  RING_DIP: 15,
  RING_TIP: 16,
  PINKY_MCP: 17,
  PINKY_PIP: 18,
  PINKY_DIP: 19,
  PINKY_TIP: 20,
} as const;

const PINCH_THRESH_SQ = 0.0025; // ~0.05 normalized

export function detectGesture(landmarks: HandLandmark[]): GestureMode {
  const w = landmarks[LM.WRIST];
  const thumbTip = landmarks[LM.THUMB_TIP];
  const indexTip = landmarks[LM.INDEX_TIP];

  const pinchD2 = dist2(thumbTip, indexTip);
  if (pinchD2 < PINCH_THRESH_SQ) {
    return "grab";
  }

  const indexUp = isExtended(w, landmarks[LM.INDEX_PIP], indexTip);
  const middleUp = isExtended(w, landmarks[LM.MIDDLE_PIP], landmarks[LM.MIDDLE_TIP]);
  const ringUp = isExtended(w, landmarks[LM.RING_PIP], landmarks[LM.RING_TIP]);
  const pinkyUp = isExtended(w, landmarks[LM.PINKY_PIP], landmarks[LM.PINKY_TIP]);

  if (indexUp && !middleUp && !ringUp && !pinkyUp) {
    return "draw";
  }

  return "idle";
}

export function landmarkToCanvas(
  lm: Pick<HandLandmark, "x" | "y">,
  width: number,
  height: number,
  mirror: boolean
): { x: number; y: number } {
  const x = mirror ? (1 - lm.x) * width : lm.x * width;
  const y = lm.y * height;
  return { x, y };
}
