// Star Critters: every critter's design, by id. Each has build(stage) -> a rig (see kit.js) for stage 1, 2 or 3.
import { Kit } from './kit.js';
import { chick, cat, bee, crab } from './designs/first.js';
import { dog, fox, tiger, lion } from './designs/cats.js';
import { pig, hog, deer, giraffe, cow } from './designs/hoofed.js';
import { bunny, beaver, monkey, koala, panda, polar, elephant } from './designs/bears.js';
import { penguin, parrot, caterpillar, fish } from './designs/wild.js';

// a plain round stand-in, for anything without a design (and for the Critterdex's empty slots)
const blob = {
  build(stage) {
    const k = new Kit(stage);
    k.ell(k.squash, [0.45, 0.42, 0.45], [0, 0.42, 0], 0xc9b8ff, { out: true, cast: true });
    const head = k.grp(k.squash, 'head', [0, 0.5, 0.1]);
    k.eyes(head, { x: 0.15, y: 0.1, z: 0.36 });
    return k.finish({ gait: 'hop' });
  },
};

export const DESIGNS = {
  chick, bunny, fish, bee, crab, caterpillar,
  dog, cat, pig, penguin, parrot, beaver,
  fox, deer, monkey, hog, koala,
  tiger, panda, polar, giraffe,
  lion, elephant, cow,
  __blob: blob,
};
