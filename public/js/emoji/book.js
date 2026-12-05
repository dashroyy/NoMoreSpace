// The Emojii Game 2. 📒 The Sticker Book: what you have done over every game (your career) and the stickers it has
// earned, kept in this browser like the hats. The game in progress counts as it goes (see R.Tally), so a sticker can
// slap onto the screen the moment you earn it; when the game ends, it is added to your career for good.
/* global EmojiRules */
import { saved } from './net.js';

const R = EmojiRules;
let tally = new R.Tally();
let arena = null; // the arena being played (yours)
let gameKey = null; // which game the tally is for (its code and seed): it is added to the career only once
let thisGame = []; // the stickers earned in this game, in order
let hatsWere = []; // the book's hats you had when this game started

export const career = () => R.careerFrom(saved.get('career', ''));
export const owned = () => R.stickerOwned(saved.get('stickers', ''));
// the stickers you have not looked at in the book yet
export const unseen = () => {
  const seen = R.stickerOwned(saved.get('stickersSeen', ''));
  return owned().filter((id) => !seen.includes(id));
};
export const markSeen = () => saved.set('stickersSeen', owned().join(','));
export const earnedThisGame = () => thisGame.slice();

// a new game (or a new arena for the same one, after coming back to the page)
export function begin(a, key) {
  if (key !== gameKey) {
    tally = new R.Tally();
    thisGame = [];
    hatsWere = R.bookHats(owned());
  }
  arena = a;
  gameKey = key;
}

// the arena's news, and the news from outside it
export const note = (e) => tally.note(e, arena);
export const knockout = () => tally.knockout();
export const lootHat = (rarity) => tally.lootHat(rarity);

// Anything new stuck in? Saves it (and its tickets) straight away; gives back the new ones.
export function check(extra = {}) {
  if (!gameKey) return [];
  const have = owned();
  const now = R.stickersEarned(R.careerAdd(career(), tally.of(arena, extra)));
  const fresh = now.filter((id) => !have.includes(id));
  if (!fresh.length) return [];
  saved.set('stickers', [...have, ...fresh].join(','));
  const paid = fresh.reduce((s, id) => s + R.STICKER_RARITY[R.STICKERS[id].rarity].tickets, 0);
  saved.set('tickets', String((Number(saved.get('tickets', 0)) || 0) + paid));
  thisGame.push(...fresh);
  return fresh;
}

// the book hats this game has won (a page filled)
export const newHats = () => R.bookHats(owned()).filter((id) => !hatsWere.includes(id));

// The game is over (or you left it): one last check, then it goes into your career for good (only once per game).
export function finish(extra = {}) {
  if (!gameKey) return [];
  const fresh = check(extra);
  if (saved.get('careerFor') !== gameKey) {
    saved.set('career', JSON.stringify(R.careerAdd(career(), tally.of(arena, extra))));
    saved.set('careerFor', gameKey);
  }
  tally = new R.Tally(); // (counted: from here on the career has it)
  arena = null;
  return fresh;
}
