import type { Contact } from './heat';

/** A puff of the cloud: how fast it catches up with the hand, and how it drifts around it. */
const PUFFS = [
  { follow: 26, orbit: 0, turn: 0, radius: 0.8, heat: 0.82 },
  { follow: 15, orbit: 0.55, turn: 0.9, radius: 0.85, heat: 0.62 },
  { follow: 12, orbit: 0.65, turn: -0.7, radius: 0.75, heat: 0.58 },
  { follow: 9, orbit: 0.75, turn: 0.55, radius: 0.8, heat: 0.52 },
  { follow: 7, orbit: 0.6, turn: -1.1, radius: 0.7, heat: 0.5 },
  { follow: 5, orbit: 0.85, turn: 0.4, radius: 0.65, heat: 0.42 },
];

/** A soft cloud of heat that trails after a point. Positions and size are in CSS pixels. */
export class Cloud {
  private puffs: { x: number; y: number; fromX: number; fromY: number }[];
  private age = Math.random() * 100;
  private speed = 0;
  private lastX: number;
  private lastY: number;

  constructor(x: number, y: number) {
    this.lastX = x;
    this.lastY = y;
    this.puffs = PUFFS.map(() => ({ x, y, fromX: x, fromY: y }));
  }

  /** `squeeze` goes from 0 to 1 as the fingers close: the cloud gathers and heats up. */
  move(x: number, y: number, size: number, squeeze: number, elapsed: number, cell: number, scroll = 0): Contact[] {
    this.age += elapsed;
    const now = Math.hypot(x - this.lastX, y - this.lastY) / elapsed;
    this.speed += (now - this.speed) * 0.2;
    this.lastX = x;
    this.lastY = y;
    const boost = 0.25 * Math.min(1, this.speed / 1600);

    return PUFFS.map((puff, n) => {
      const p = this.puffs[n];
      const catchUp = 1 - Math.exp(-elapsed * puff.follow);
      p.x += (x - p.x) * catchUp;
      p.y += (y - p.y) * catchUp;

      const angle = n * 2.4 + this.age * puff.turn;
      const breath = 1 + 0.25 * Math.sin(this.age * 1.3 + n * 1.7);
      const orbit = puff.orbit * size * breath * (1 - 0.7 * squeeze);
      const toX = p.x + Math.cos(angle) * orbit;
      const toY = p.y + Math.sin(angle) * orbit * 0.8 + scroll;
      const contact: Contact = {
        x0: p.fromX / cell,
        y0: p.fromY / cell,
        x1: toX / cell,
        y1: toY / cell,
        radius: Math.max(2.5, (puff.radius * size * (1 - 0.25 * squeeze)) / cell),
        heat: puff.heat + boost + 0.25 * squeeze,
      };
      p.fromX = toX;
      p.fromY = toY;
      return contact;
    });
  }
}
