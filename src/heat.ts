import { Material, PHYSICS } from './materials';

/** A warm capsule pressed against the wall. Positions and radius are in cells. */
export interface Contact {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  radius: number;
  /** Temperature the wall is pulled towards: about 0.5 is a resting hand, 1 is the hottest color. */
  heat: number;
}

interface Wave {
  x: number;
  y: number;
  age: number;
  /** Seconds until it has faded. */
  life: number;
}

const STEP = 1 / 60;
const WAVE_SPEED = 900; // CSS pixels per second
const WAVE_WIDTH = 150; // CSS pixels
const WAVE_LIFE = 1.3; // seconds

/** Heat for the whole page. Rows with no heat in or next to them are skipped, so tall pages stay cheap. */
export class HeatGrid {
  readonly heat: Float32Array;
  /** Passing waves. Drawn over the heat, and gone as soon as the wave moves on. */
  readonly flash: Float32Array;
  private next: Float32Array;
  private hot: Uint8Array;
  private waves: Wave[] = [];

  cooling = 1;
  spread = 0.4;

  constructor(
    readonly cols: number,
    readonly rows: number,
    readonly material: Uint8Array,
    /** Cell size in CSS pixels. */
    private readonly cell: number,
  ) {
    this.heat = new Float32Array(cols * rows);
    this.next = new Float32Array(cols * rows);
    this.flash = new Float32Array(cols * rows);
    this.hot = new Uint8Array(rows);
  }

  /** `strength` 1 is a full click; smaller waves fade sooner. */
  wave(x: number, y: number, strength = 1) {
    this.waves.push({ x, y, age: 0, life: WAVE_LIFE * strength });
    if (this.waves.length > 6) this.waves.shift();
  }

  /** Advance one fixed step of 1/60 second. */
  step(contacts: Contact[]) {
    this.spreadAndCool();
    for (const c of contacts) this.press(c);
    if (this.waves.length > 0) {
      this.flash.fill(0);
      this.waves = this.waves.filter((w) => (w.age += STEP) < w.life);
      for (const w of this.waves) this.ripple(w);
    }
  }

  private spreadAndCool() {
    const { cols, rows, material, heat, next, hot } = this;
    const keep: number[] = [];
    const conduct: number[] = [];
    const drain: number[] = [];
    for (const m of Object.values(Material)) {
      const rate = PHYSICS[m].cool * this.cooling;
      keep[m] = Math.exp(-rate * STEP);
      // Iron passes heat along whatever the setting, since that is its whole point.
      conduct[m] = PHYSICS[m].conduct * (m === Material.iron ? 1 : this.spread);
      drain[m] = Math.min(0.04, PHYSICS[m].cool * 0.04) * this.cooling * STEP;
    }

    const active: number[] = [];
    for (let y = 0; y < rows; y++) if (hot[y] || hot[y - 1] || hot[y + 1]) active.push(y);

    for (const y of active) {
      const up = y > 0 ? -cols : 0;
      const down = y < rows - 1 ? cols : 0;
      let any = 0;
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        const h = heat[i];
        const m = material[i];
        const around =
          (heat[i + up] + heat[i + down] + heat[x > 0 ? i - 1 : i] + heat[x < cols - 1 ? i + 1 : i]) / 4;
        const h2 = (h + (around - h) * conduct[m]) * keep[m] - drain[m];
        next[i] = h2 > 0 ? h2 : 0;
        if (h2 > 0) any = 1;
      }
      hot[y] = any;
    }
    for (const y of active) heat.set(next.subarray(y * cols, (y + 1) * cols), y * cols);
  }

  private press({ x0, y0, x1, y1, radius, heat: target }: Contact) {
    const { cols, rows } = this;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len2 = dx * dx + dy * dy;
    const minX = Math.max(0, Math.floor(Math.min(x0, x1) - radius));
    const maxX = Math.min(cols - 1, Math.ceil(Math.max(x0, x1) + radius));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1) - radius));
    const maxY = Math.min(rows - 1, Math.ceil(Math.max(y0, y1) + radius));

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5 - x0;
        const py = y + 0.5 - y0;
        const t = len2 > 0 ? Math.min(1, Math.max(0, (px * dx + py * dy) / len2)) : 0;
        const d = Math.hypot(px - dx * t, py - dy * t) / radius;
        if (d < 1) this.warm(x, y, target * (1 - d * d), 0.35);
      }
    }
  }

  private ripple(w: Wave) {
    const { cols, rows, flash, cell } = this;
    const front = (w.age * WAVE_SPEED) / cell;
    const width = WAVE_WIDTH / cell;
    const fade = 1 - w.age / w.life;
    const minY = Math.max(0, Math.floor(w.y - front));
    const maxY = Math.min(rows - 1, Math.ceil(w.y + front));
    for (let y = minY; y <= maxY; y++) {
      for (let x = 0; x < cols; x++) {
        const behind = front - Math.hypot(x + 0.5 - w.x, y + 0.5 - w.y);
        if (behind < 0 || behind > width) continue;
        const i = y * cols + x;
        const glow = fade * (1 - behind / width);
        flash[i] = Math.max(flash[i], glow);
        // A little heat stays behind, mostly noticeable in the words.
        this.warm(x, y, glow * 0.25, 0.3);
      }
    }
  }

  private warm(x: number, y: number, target: number, rate: number) {
    const i = y * this.cols + x;
    if (target <= this.heat[i]) return;
    this.heat[i] += (target - this.heat[i]) * rate;
    this.hot[y] = 1;
  }
}
