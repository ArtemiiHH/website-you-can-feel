import { HandLandmarker, type HandLandmarkerOptions } from '@mediapipe/tasks-vision';
import loaderPath from '@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.js?url';
import binaryPath from '@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.wasm?url';

/** Runs MediaPipe away from the page, so tracking never slows down drawing. */

export type ToWorker =
  | { type: 'load'; model: string }
  | { type: 'frame'; frame: ImageBitmap; time: number };

export type FromWorker =
  | { type: 'ready' }
  | { type: 'failed'; reason: string }
  /** Per hand: 21 points as x, y pairs, from 0 to 1 across the camera picture. */
  | { type: 'hands'; hands: number[][]; time: number };

// MediaPipe reports usage metrics to Google. The page promises that nothing leaves the
// browser, so this worker can only talk to its own site. MediaPipe copes with the refusal.
const siteFetch = self.fetch.bind(self);
self.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input, self.location.href);
  const local = url.origin === self.location.origin || url.protocol === 'data:' || url.protocol === 'blob:';
  return local ? siteFetch(input, init) : Promise.reject(new TypeError(`Blocked: ${url.origin}`));
};

const post = (message: FromWorker) => self.postMessage(message);
let landmarker: HandLandmarker | undefined;

/** Without a real graphics card, "GPU" tracking can be far slower than the processor. */
const TOO_SLOW = 90; // milliseconds per frame
/** GPU frames to time before deciding. The first ones include setup, so only the fastest counts. */
let trial = 0;
let fastest = Infinity;

async function checkSpeed(took: number) {
  if (trial === 0) return;
  fastest = Math.min(fastest, took);
  trial = fastest < TOO_SLOW ? 0 : trial - 1;
  if (trial > 0 || fastest < TOO_SLOW) return;
  await landmarker!.setOptions({ baseOptions: { delegate: 'CPU' } });
}

async function load(model: string) {
  const files = {
    wasmLoaderPath: new URL(loaderPath, self.location.href).href,
    wasmBinaryPath: new URL(binaryPath, self.location.href).href,
  };
  const options = (delegate: 'GPU' | 'CPU'): HandLandmarkerOptions => ({
    baseOptions: { modelAssetPath: model, delegate },
    runningMode: 'VIDEO',
    numHands: 2,
  });
  try {
    landmarker = await HandLandmarker.createFromOptions(files, options('GPU'));
    trial = 4;
  } catch {
    landmarker = await HandLandmarker.createFromOptions(files, options('CPU'));
  }
}

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === 'load') {
    try {
      await load(data.model);
      post({ type: 'ready' });
    } catch (error) {
      post({ type: 'failed', reason: String(error) });
    }
  } else {
    const { frame, time } = data;
    try {
      const start = performance.now();
      const { landmarks } = landmarker!.detectForVideo(frame, time);
      await checkSpeed(performance.now() - start);
      post({ type: 'hands', time, hands: landmarks.map((hand) => hand.flatMap(({ x, y }) => [x, y])) });
    } catch (error) {
      post({ type: 'failed', reason: String(error) });
    } finally {
      frame.close();
    }
  }
};
