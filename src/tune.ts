const DEFAULTS = {
  /** null: chosen to suit the screen, about 11 CSS pixels. */
  cell: null as number | null,
  cooling: 0.75,
  spread: 1,
  dither: 2,
};

export const settings = { ...DEFAULTS };

const form = document.getElementById('tune') as HTMLFormElement;
const opener = document.getElementById('open')!;
const slider = (name: string) => form.elements.namedItem(name) as HTMLInputElement;

/** Show the values in use. */
export function syncSliders(cell: number, biggest: number) {
  slider('cell').max = String(biggest);
  slider('cell').value = String(cell);
  slider('cooling').value = String(settings.cooling);
  slider('spread').value = String(settings.spread);
  slider('dither').value = String(settings.dither);
}

export function setUpTuning(onChange: (resized: boolean) => void) {
  const show = (open: boolean) => {
    form.hidden = !open;
    opener.setAttribute('aria-expanded', String(open));
    (open ? slider('cell') : opener).focus({ preventScroll: true });
  };
  opener.addEventListener('click', () => show(form.hidden !== false));
  document.getElementById('close')!.addEventListener('click', () => show(false));
  document.getElementById('reset')!.addEventListener('click', () => {
    Object.assign(settings, DEFAULTS);
    onChange(true);
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !form.hidden) show(false);
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('input', (e) => {
    const { name, valueAsNumber } = e.target as HTMLInputElement;
    settings[name as keyof typeof settings] = valueAsNumber;
    onChange(name === 'cell');
  });
}
