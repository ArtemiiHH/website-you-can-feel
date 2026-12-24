import type { HandSource, HandState } from './hand';

const LABEL: Record<HandState, string> = {
  off: 'Use your hand',
  asking: 'Starting camera',
  loading: 'Starting camera',
  on: 'Turn off camera',
};

/** Connects the camera buttons and the status bar. Returns a function to call every frame. */
export function setUpCamera(hands: HandSource) {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-camera]')];
  const bar = document.getElementById('camera-bar')!;
  const status = document.getElementById('camera-status')!;
  const dismiss = document.getElementById('camera-off')!;
  let lastSeen = 0;

  const say = (text: string) => {
    if (status.textContent !== text) status.textContent = text;
  };

  hands.onState = (state, problem) => {
    bar.hidden = state === 'off' && !problem;
    dismiss.textContent = state === 'off' ? 'Close' : state === 'on' ? 'Turn off camera' : 'Cancel';
    for (const b of buttons) {
      b.textContent = LABEL[state];
      b.setAttribute('aria-disabled', String(state === 'asking' || state === 'loading'));
    }
    lastSeen = 0;
    if (problem) say(problem);
    else if (state === 'asking') say('Allow the camera in your browser to begin.');
    else if (state === 'loading') say('Getting hand tracking ready. The first time takes a few seconds.');
  };

  for (const b of buttons) {
    b.addEventListener('click', () => {
      if (hands.state === 'off') hands.start();
      else if (hands.state === 'on') hands.stop();
    });
  }
  dismiss.addEventListener('click', () => hands.stop());

  return (now: number) => {
    if (hands.state !== 'on') return;
    if (hands.visible) lastSeen = now;
    const found = lastSeen > 0 && now - lastSeen < 1500;
    say(found ? 'Pinch your thumb and finger to click.' : 'Camera on. Hold your hand up to it.');
  };
}
