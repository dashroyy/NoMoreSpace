// How each task mini-game introduces itself: a big icon, two or three words and a row of pips (or a hold
// ring) instead of a sentence. `tip` is the old sentence, kept for the ❔ button and the tooltip; plants'
// tip is null because each theme words it differently (themeInfo().plants). The Use button in the action
// bar shows the same icon, so the button you press and the screen it opens match.
// No imports, so the node tests can load it directly.
export const TASK_LOOK = {
  thrusters: { icon: '🔥', words: 'FIRE ON GREEN', pips: 3, tip: 'Press FIRE (or Enter / Space) when the needle is in the green zone. 3 times.' },
  core: { icon: '⚛️', words: 'COPY COLOURS', pips: 4, watch: 'WATCH 👀', go: 'YOUR TURN', tip: 'Watch the core pulse, then repeat the sequence.' },
  samples: { icon: '🧫', words: 'MATCH PAIRS', pips: 4, tip: 'Match the pairs of samples.' },
  plants: { icon: '🪴', words: 'WATER ALL', pips: 6, tip: null },
  signal: { icon: '📡', words: 'MATCH + HOLD', hold: 1.2, tip: 'Slide until the green wave matches the target, and hold it.' },
  course: { icon: '🧭', words: 'STARS 1→6', pips: 6, tip: 'Plot the escape course: click the stars from 1 to 6.' },
  noodles: { icon: '🍜', words: 'FOLLOW RECIPE', pips: 4, faces: true, tip: 'Add the ingredients in recipe order. A wrong one starts the pot again.' },
  hamsters: { icon: '🐹', words: 'CATCH 6', pips: 6, tip: 'Catch 6 escaped space hamsters!' },
  telescope: { icon: '🔭', words: 'AIM + HOLD', hold: 1.0, tip: 'Drag (or use the arrows) to centre the telescope on the blinking star, and hold.' },
  vents: { icon: '💨', words: 'MASH PURGE', pips: 5, tip: 'Mash PURGE to blow the gunk out of the vents (before the pressure leaks away)!' },
  cat: { icon: '🐱', words: 'FEED 5', pips: 5, tip: 'The ship cat is HUNGRY. Throw it 5 space fish (it dodges sometimes).' },
};

// the red chip on a miss: ✖, or ✖ ↺ when the task starts again from the beginning
export function missText(reset) {
  return reset ? '✖ ↺' : '✖';
}
