/** How far outside a button or link, in CSS pixels, the cloud still reaches it. */
const REACH = 44;

export interface Aim {
  x: number;
  y: number;
}

let held = new Set<HTMLElement>();

/** The button or link nearest to a point in the window, if one is close enough and not covered. */
export function findTarget({ x, y }: Aim): HTMLElement | undefined {
  let best: HTMLElement | undefined;
  let nearest = REACH;
  for (const el of document.querySelectorAll<HTMLElement>('a, button:not([aria-disabled="true"])')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0) continue;
    const px = Math.min(r.right - 2, Math.max(r.left + 2, x));
    const py = Math.min(r.bottom - 2, Math.max(r.top + 2, y));
    const d = Math.hypot(px - x, py - y);
    if (d < nearest && el.contains(document.elementFromPoint(px, py))) {
      nearest = d;
      best = el;
    }
  }
  return best;
}

/** Light up whatever the hands would click right now. */
export function highlight(aims: Aim[]) {
  const next = new Set(aims.map(findTarget).filter((el) => el !== undefined));
  for (const el of held) if (!next.has(el)) el.classList.remove('held');
  for (const el of next) el.classList.add('held');
  held = next;
}
