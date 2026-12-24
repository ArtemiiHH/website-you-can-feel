/** Thumb and index finger closer than this, in palm lengths, count as a click. */
const CLOSED = 0.28;
/** They must part this far before the next click. */
const OPEN = 0.42;

/** Reads a hand of 21 points, given as x, y pairs in the same unit both ways. */
export function readHand(points: number[]) {
  const span = (a: number, b: number) =>
    Math.hypot(points[a * 2] - points[b * 2], points[a * 2 + 1] - points[b * 2 + 1]);
  // Whichever way the hand tilts, one of these stays close to the real palm size.
  const palm = Math.max(span(0, 9), span(5, 17) * 1.3);
  const gap = span(4, 8) / palm;
  // In a fist the thumb also meets the index finger, but the fingertips fold back to the palm.
  const fist = span(0, 12) < span(0, 9) * 1.1 && span(0, 8) < span(0, 5) * 1.25;
  return {
    /** Between thumb tip and index fingertip. It barely moves during a pinch, so aim stays steady. */
    x: (points[8] + points[16]) / 2,
    y: (points[9] + points[17]) / 2,
    palm,
    squeeze: fist ? 0 : Math.min(1, Math.max(0, (0.9 - gap) / (0.9 - CLOSED))),
    /** Whether the fingers are pinched, given whether they were a moment ago. */
    pinched: (before: boolean) => !fist && gap < (before ? OPEN : CLOSED),
  };
}
