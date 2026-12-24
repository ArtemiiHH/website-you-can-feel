import { FIGURES, headline, type Art } from './art';
import { Material } from './materials';

/** Pixel size, in CSS pixels, that the wall aims for when the visitor has not chosen one. */
const TARGET_CELL = 11;
/** Space kept around the headline, in letter dots. */
const MARGIN = { landscape: { x: 7, y: 4 }, portrait: { x: 2, y: 19 } };

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  cols: number;
  rows: number;
  material: Uint8Array;
  /** Cell size in device pixels, always whole so borders stay sharp. */
  deviceCell: number;
  /** Cell size in CSS pixels. */
  cell: number;
  /** Largest useful pixel size, in CSS pixels. */
  biggest: number;
  headline: Box;
  preview: Box;
}

const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];

export function layoutPage(chosen: number | null, dpr: number): Layout {
  const { clientWidth: width, clientHeight: height } = document.documentElement;
  const portrait = width / height < 0.95;
  const title = headline(portrait);
  const titleW = title.dots[0].length;
  const titleH = title.dots.length;
  const header = document.querySelector('header')!.offsetHeight;
  const margin = portrait ? MARGIN.portrait : MARGIN.landscape;

  // The largest letter dot that fits, then pixels that divide it evenly.
  const dot = Math.max(8, Math.min(width / (titleW + margin.x), (height - header) / (titleH + margin.y)));
  const wanted = chosen === null ? dot / Math.max(1, Math.round(dot / TARGET_CELL)) : Math.min(chosen, dot);
  const deviceCell = Math.max(4, Math.floor(wanted * dpr + 0.001));
  const cell = deviceCell / dpr;
  const scaleOf = (space: number, dots: number) => Math.max(1, Math.floor(space / (dots * cell) + 0.001));

  // Give every drawing its size first, so the text can flow around it.
  const drawings = all('[data-art]').map((el) => {
    const name = el.dataset.art!;
    const art: Art = name === 'headline' ? title : FIGURES[name];
    const w = art.dots[0].length;
    const scale = name === 'headline' ? scaleOf(dot, 1) : scaleOf(el.parentElement!.clientWidth, 16);
    el.style.width = `${w * scale * cell}px`;
    el.style.height = `${art.dots.length * scale * cell}px`;
    if (name === 'headline') {
      document.documentElement.style.setProperty('--dot', `${scale * cell}px`);
    }
    return { el, art, scale };
  });

  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(document.body.offsetHeight / cell);
  const material = new Uint8Array(cols * rows);

  const boxOf = (el: HTMLElement): Box => {
    const r = el.getBoundingClientRect();
    return { x: r.left / cell, y: (r.top + scrollY) / cell, w: r.width / cell, h: r.height / cell };
  };
  const fill = (x0: number, y0: number, x1: number, y1: number, m: Material) => {
    for (let y = Math.max(0, y0); y < Math.min(rows, y1); y++)
      for (let x = Math.max(0, x0); x < Math.min(cols, x1); x++) material[y * cols + x] = m;
  };

  const preview = boxOf(document.getElementById('preview')!);

  for (const el of all('[data-quiet]')) {
    const b = boxOf(el);
    const pad = 10 / cell;
    fill(
      Math.floor(b.x - pad),
      Math.floor(b.y - pad),
      Math.ceil(b.x + b.w + pad),
      Math.ceil(b.y + b.h + pad),
      Material.quiet,
    );
  }

  for (const { el, art, scale } of drawings) {
    const b = boxOf(el);
    const left = Math.round(b.x);
    const top = Math.round(b.y);
    art.dots.forEach((row, y) =>
      [...row].forEach((dot, x) => {
        if (dot !== '#') return;
        fill(left + x * scale, top + y * scale, left + (x + 1) * scale, top + (y + 1) * scale, art.material);
      }),
    );
  }

  return {
    cols,
    rows,
    material,
    deviceCell,
    cell,
    biggest: dot,
    headline: boxOf(drawings.find((d) => d.art === title)!.el),
    preview,
  };
}
