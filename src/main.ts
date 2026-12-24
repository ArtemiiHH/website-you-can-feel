import '@fontsource-variable/familjen-grotesk';
import './style.css';
import { setUpCamera } from './camera-ui';
import { Cloud } from './cloud';
import { HandSource } from './hand';
import { findTarget, highlight } from './hand-click';
import { HeatGrid, type Contact } from './heat';
import { layoutPage, type Layout } from './layout';
import { PointerSource, touchRadius } from './pointer';
import { setUpTuning, settings, syncSliders } from './tune';
import { Wall } from './wall';

const STEP = 1 / 60;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

function start(wall: Wall) {
  const pointer = new PointerSource();
  const hands = new HandSource();
  const updateCamera = setUpCamera(hands);
  let grid: HeatGrid;
  let layout: Layout;

  function build() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    layout = layoutPage(settings.cell, dpr);
    grid = new HeatGrid(layout.cols, layout.rows, layout.material, layout.cell);
    wall.resize(layout, dpr);
    applySettings();
  }

  function applySettings() {
    grid.cooling = settings.cooling;
    grid.spread = settings.spread;
    syncSliders(layout.cell, layout.biggest);
  }

  setUpTuning((resized) => (resized ? build() : applySettings()));
  pointer.onPress = (x, y) => {
    if (!calm.matches) grid.wave(x / layout.cell, y / layout.cell);
  };

  hands.onPinch = (x, y) => {
    pointer.onPress?.(x, y + scrollY);
    findTarget({ x, y })?.click();
  };

  const visible = (top: number, height: number) =>
    (top + height) * layout.cell > scrollY && top * layout.cell < scrollY + innerHeight;

  /** An unseen hand strokes the headline until the visitor touches the page. */
  function sweep(clock: number, elapsed: number): Contact[] {
    const { headline: box, cell } = layout;
    if (pointer.used || hands.state !== 'off' || calm.matches || !visible(box.y, box.h)) return [];
    const DURATION = 2.2;
    const EVERY = 8;
    const t = ((clock - 0.7) % EVERY) / DURATION;
    if (t < 0 || t > 1) return [];
    const reach = 90 / cell;
    const at = (u: number) => ({
      x: box.x - reach + (box.w + reach * 2) * u,
      y: box.y + box.h * (0.42 + 0.34 * Math.sin(u * 5.2 - 0.6)),
    });
    const a = at(Math.max(0, t - elapsed / DURATION));
    const b = at(t);
    return [{ x0: a.x, y0: a.y, x1: b.x, y1: b.y, radius: touchRadius(cell) * 1.2, heat: 1.05 }];
  }

  /** A preview of the camera: a cloud that wanders and clicks until a real hand shows up. */
  let preview: Cloud | undefined;
  let nextClick = 0;
  function wander(clock: number, elapsed: number): Contact[] {
    const { preview: box, cell } = layout;
    if (hands.visible || !visible(box.y, box.h)) {
      preview = undefined;
      return [];
    }
    const t = calm.matches ? 0 : clock;
    const x = (box.x + box.w * (0.5 + 0.26 * Math.sin(t * 0.9))) * cell;
    const y = (box.y + box.h * (0.5 + 0.24 * Math.sin(t * 1.37 + 1))) * cell;
    if (!preview) {
      preview = new Cloud(x, y);
      nextClick = clock + 2;
    }
    const wait = nextClick - clock;
    if (wait <= 0) {
      if (!calm.matches) grid.wave(x / cell, y / cell, 0.45);
      nextClick = clock + 3.5;
    }
    const squeeze = calm.matches ? 0 : Math.max(0, 1 - Math.abs(wait) / 0.35);
    return preview.move(x, y, Math.min(110, box.w * cell * 0.2), squeeze, calm.matches ? 1e-6 : elapsed, cell);
  }

  build();
  // Rebuild when the page changes shape, but not when a phone hides its address bar.
  let shape = '';
  const watcher = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = document.documentElement;
    const now = [clientWidth, clientHeight, devicePixelRatio, document.body.offsetHeight].join();
    if (now === shape) return;
    build();
    shape = [clientWidth, clientHeight, devicePixelRatio, document.body.offsetHeight].join();
  });
  watcher.observe(document.documentElement);
  watcher.observe(document.body);
  document.fonts.ready.then(build);

  let last = performance.now();
  let clock = 0;
  let owed = 0;
  function frame(now: number) {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    clock += dt;
    owed += dt;
    const steps = Math.floor(owed / STEP);
    if (steps > 0) {
      const elapsed = steps * STEP;
      owed -= elapsed;
      const { cell } = layout;
      const held = hands.read(elapsed, cell);
      const touch = pointer.read(elapsed, cell);
      // A mouse left lying still should not burn a second spot beside a real hand.
      const forgotten = hands.state === 'on' && now - pointer.lastMove > 1500;
      const contacts = [...held, ...(forgotten ? [] : touch), ...sweep(clock, elapsed), ...wander(clock, elapsed)];
      for (let i = 0; i < steps; i++) grid.step(contacts);
    }
    updateCamera(now);
    highlight(hands.aims);
    wall.draw(grid, calm.matches ? 0 : clock, settings.dither);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

let wall: Wall | undefined;
try {
  wall = new Wall(document.getElementById('wall') as HTMLCanvasElement);
} catch (error) {
  console.warn('The wall needs WebGL2.', error);
  document.documentElement.classList.add('no-wall');
}
if (wall) start(wall);
