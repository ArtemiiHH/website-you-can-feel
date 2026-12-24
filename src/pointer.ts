import type { Contact } from './heat';

/** Turns mouse and touch into contacts. HandSource does the same for the camera. */
export class PointerSource {
  /** True once the visitor has touched the wall. */
  used = false;
  /** When the pointer last moved, in performance.now() time. */
  lastMove = 0;
  /** Called with page coordinates in CSS pixels. */
  onPress?: (x: number, y: number) => void;

  // Position in the window; the path below is on the page, so scrolling strokes the wall too.
  private x = 0;
  private y = 0;
  private fromX = 0;
  private fromY = 0;
  private active = false;
  private speed = 0;

  constructor() {
    addEventListener('pointermove', (e) => e.isPrimary && this.move(e));
    addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) return;
      this.move(e);
      if ((e.target as Element).closest?.('a, button, header, #tune, #camera-bar')) return;
      this.onPress?.(e.clientX, e.clientY + scrollY);
    });
    const release = (e: PointerEvent) => {
      if (e.isPrimary && e.pointerType !== 'mouse') this.active = false;
    };
    addEventListener('pointerup', release);
    addEventListener('pointercancel', release);
    document.documentElement.addEventListener('pointerleave', () => (this.active = false));
    addEventListener('blur', () => (this.active = false));
  }

  private move(e: PointerEvent) {
    this.x = e.clientX;
    this.y = e.clientY;
    if (!this.active) {
      this.fromX = this.x;
      this.fromY = this.y + scrollY;
      this.speed = 0;
    }
    this.active = true;
    this.used = true;
    this.lastMove = performance.now();
  }

  /** The path covered since the last call. `elapsed` is in seconds, `cell` in CSS pixels. */
  read(elapsed: number, cell: number): Contact[] {
    if (!this.active) return [];
    const { fromX, fromY, x } = this;
    const y = this.y + scrollY;
    this.fromX = x;
    this.fromY = y;
    const now = Math.hypot(x - fromX, y - fromY) / elapsed;
    this.speed += (now - this.speed) * 0.25;
    return [
      {
        x0: fromX / cell,
        y0: fromY / cell,
        x1: x / cell,
        y1: y / cell,
        radius: touchRadius(cell),
        heat: 0.6 + 0.55 * Math.min(1, this.speed / 1600),
      },
    ];
  }
}

/** A palm-sized touch in cells: smaller on small screens, but always a few pixels of the wall. */
export const touchRadius = (cell: number) => Math.max(2.6, Math.min(80, innerWidth * 0.11) / cell);
