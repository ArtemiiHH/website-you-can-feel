import { Cloud } from './cloud';
import type { FromWorker, ToWorker } from './hand-worker';
import type { Contact } from './heat';
import { readHand } from './pinch';

export type HandState = 'off' | 'asking' | 'loading' | 'on';

/** How far past the window the camera picture reaches, so hands get to the edges comfortably. */
const REACH = 1.4;
/** Seconds a hand may be absent from the camera picture before it is let go. */
const PATIENCE = 0.25;
/** Seconds without any answer from the tracker before all hands are let go. */
const SILENCE = 1.5;

/** One Euro filter: steady when the hand is still, quick when it moves. */
class OneEuro {
  private value: number;
  private slope = 0;

  constructor(first: number) {
    this.value = first;
  }

  next(raw: number, dt: number) {
    const blend = (cutoff: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    this.slope += ((raw - this.value) / dt - this.slope) * blend(1);
    this.value += (raw - this.value) * blend(1.5 + 0.01 * Math.abs(this.slope));
    return this.value;
  }
}

/** One hand, in window coordinates (CSS pixels). */
interface Track {
  /** Smoothing for x, y and size. */
  filters: OneEuro[];
  target: number[];
  shown: number[];
  cloud: Cloud;
  squeeze: number;
  pinched: boolean;
  /** Seconds since the tracker last found this hand, counted in camera frames. */
  missing: number;
}

/** Turns hands in front of the camera into clouds of heat, and pinches into clicks. */
export class HandSource {
  state: HandState = 'off';
  onState?: (state: HandState, problem?: string) => void;
  /** Called with window coordinates when thumb and index finger meet. */
  onPinch?: (x: number, y: number) => void;

  private tracks: Track[] = [];
  private video = document.createElement('video');
  private stream?: MediaStream;
  private worker?: Worker;
  private busy = false;
  private lastResult = 0;
  /** Changes on every start and stop, so late replies from an old session are ignored. */
  private session = 0;

  constructor() {
    this.video.muted = true;
    this.video.playsInline = true;
  }

  get visible() {
    return this.tracks.length > 0;
  }

  /** Where each hand points, in window coordinates. */
  get aims() {
    return this.tracks.map(({ shown: [x, y] }) => ({ x, y }));
  }

  async start() {
    if (this.state !== 'off') return;
    const session = ++this.session;
    const stale = () => session !== this.session;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.stop('This page can only use a camera over HTTPS or on localhost.');
      return;
    }

    this.change('asking');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
      });
    } catch (error) {
      if (!stale()) this.stop(explain(error));
      return;
    }
    if (stale()) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;
    stream.getVideoTracks()[0].addEventListener('ended', () => {
      if (!stale()) this.stop('The camera was disconnected. Reconnect it and try again.');
    });

    this.change('loading');
    const worker = new Worker(new URL('./hand-worker.ts', import.meta.url), { type: 'module' });
    this.worker = worker;
    const fail = (reason: unknown) => {
      if (stale()) return;
      console.warn('Hand tracking failed.', reason);
      this.stop('Hand tracking could not run. Reload the page and try again.');
    };
    worker.onerror = (e) => fail(e.message);
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (stale()) return;
      if (data.type === 'failed') fail(data.reason);
      else if (data.type === 'hands') this.receive(data.hands, data.time);
      else {
        this.change('on');
        this.watch(session);
      }
    };
    const model = new URL(`${import.meta.env.BASE_URL}models/hand_landmarker.task`, location.href).href;
    this.send({ type: 'load', model });

    this.video.srcObject = stream;
    this.video.play().catch(fail);
  }

  stop(problem?: string) {
    this.session++;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = undefined;
    this.video.srcObject = null;
    this.worker?.terminate();
    this.worker = undefined;
    this.tracks = [];
    this.busy = false;
    this.lastResult = 0;
    this.change('off', problem);
  }

  private change(state: HandState, problem?: string) {
    this.state = state;
    this.onState?.(state, problem);
  }

  private send(message: ToWorker, transfer: Transferable[] = []) {
    this.worker?.postMessage(message, transfer);
  }

  /** Send each new camera frame to the worker, skipping frames while it is still busy. */
  private watch(session: number) {
    let seen = -1;
    const look = async () => {
      if (session !== this.session) return;
      requestAnimationFrame(look);
      const { video } = this;
      if (this.busy || video.readyState < 2 || video.currentTime === seen) return;
      seen = video.currentTime;
      this.busy = true;
      try {
        const time = performance.now();
        const frame = await createImageBitmap(video);
        if (session === this.session) this.send({ type: 'frame', frame, time }, [frame]);
        else frame.close();
      } catch {
        // The frame was not ready; the next one will be.
        if (session === this.session) this.busy = false;
      }
    };
    look();
  }

  private receive(hands: number[][], time: number) {
    this.busy = false;
    const dt = Math.min(0.2, Math.max(0.005, (time - this.lastResult) / 1000));
    this.lastResult = time;

    const free = new Set(this.tracks);
    for (const hand of hands) {
      const seen = readHand(this.toWindow(hand));
      const raw = [seen.x, seen.y, Math.min(170, Math.max(70, seen.palm * 0.5))];
      // Hands can swap places in the list, so match each to the nearest known one.
      let match: Track | undefined;
      let nearest = 0.35 * Math.max(innerWidth, innerHeight);
      for (const track of free) {
        const d = Math.hypot(track.target[0] - seen.x, track.target[1] - seen.y);
        if (d < nearest) {
          nearest = d;
          match = track;
        }
      }
      if (match) {
        free.delete(match);
        match.target = raw.map((v, i) => match.filters[i].next(v, dt));
        match.missing = 0;
        match.squeeze = seen.squeeze;
        const pinched = seen.pinched(match.pinched);
        const clicked = pinched && !match.pinched;
        match.pinched = pinched;
        if (clicked) this.onPinch?.(match.shown[0], match.shown[1]);
      } else {
        this.tracks.push({
          filters: raw.map((v) => new OneEuro(v)),
          target: raw,
          shown: [...raw],
          cloud: new Cloud(seen.x, seen.y),
          squeeze: seen.squeeze,
          // A hand that arrives already pinched has not clicked anything.
          pinched: seen.pinched(true),
          missing: 0,
        });
      }
    }
    for (const track of free) track.missing += dt;
    this.tracks = this.tracks.filter((t) => t.missing < PATIENCE);
  }

  /** Mirror the picture and let it cover the window without stretching the hand. */
  private toWindow(hand: number[]) {
    const { videoWidth, videoHeight } = this.video;
    const scale = Math.max(innerWidth / videoWidth, innerHeight / videoHeight) * REACH;
    return hand.map((v, i) =>
      i % 2 === 0
        ? innerWidth / 2 + (0.5 - v) * videoWidth * scale
        : innerHeight / 2 + (v - 0.5) * videoHeight * scale,
    );
  }

  /** The hands as clouds of heat. `elapsed` is in seconds, `cell` in CSS pixels. */
  read(elapsed: number, cell: number): Contact[] {
    if (performance.now() - this.lastResult > SILENCE * 1000) this.tracks = [];

    // The camera is slower than the screen, so glide between its frames.
    const glide = 1 - Math.exp(-elapsed * 28);
    return this.tracks.flatMap(({ shown, target, cloud, squeeze }) => {
      for (let i = 0; i < shown.length; i++) shown[i] += (target[i] - shown[i]) * glide;
      const [x, y, size] = shown;
      return cloud.move(x, y, size, squeeze, elapsed, cell, scrollY);
    });
  }
}

function explain(error: unknown) {
  switch (error instanceof DOMException ? error.name : '') {
    case 'NotAllowedError':
      return 'The camera is blocked. Allow it in your browser’s site settings, then try again.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No camera found. Connect one and try again.';
    case 'NotReadableError':
      return 'Another app is using the camera. Close it and try again.';
    default:
      return 'The camera could not start. Try again.';
  }
}
