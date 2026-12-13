// Pictures for what only you know: team banners, goal pictograms, wake chips, team order, the role-flip plan and
// the body of an info-note tile. Pure functions with NO imports, so node tests load this file directly and nothing
// here can form an import cycle. Every caller passes in the lookups it needs.
//
// Hidden-info rules this file keeps: everything is drawn from what the viewer believes (their believed role, the
// note's own fields), never from whether a note is true, and a false note has the same fields as a true one, so it
// draws exactly the same way.

export const EVIL = '😈'; // "evil" in general; the demon gets its own glyph (store.js demonGlyph)

// The team pill: GOOD / EVIL (FAITHFUL / TRAITOR on the Traitors script, the same words as the dusk unmask).
export function teamBanner(team, script) {
  const traitors = script === 'traitors';
  if (team === 'infiltrators') return traitors ? '🗡️ TRAITOR' : `${EVIL} EVIL`;
  return traitors ? '🛡️ FAITHFUL' : '🛡️ GOOD';
}

// The goal as a pictogram: crew hunts the demon, evil keeps it alive until 2 remain. D = the script's demon glyph.
export function goalGlyphs(team, D) {
  return team === 'infiltrators' ? `🛡️ ${D} ➜ 🧑‍🚀×2` : `🎯 ${D} ➜ ☠️`;
}

// The same goal in words (tooltips and tap-to-read). demonName comes from themeInfo().demonName.
export function goalLine(team, demonName) {
  return team === 'crew' ? `You are GOOD. Find and airlock ${demonName}.` : `You are EVIL. Keep ${demonName} alive until only 2 remain.`;
}

// When the role acts, as one chip. (The sentence is rolecard.js wakeText.) Not "🌙1": that means Night 1 on a note.
export function wakeChip(r) {
  const n = r?.night;
  if (n?.onDeath) return '💀🌙';
  if (n?.first && n?.other) return '🌙 🔁';
  if (n?.first) return '🌙 1st';
  if (n?.other) return '🌙 2+';
  if (r?.tags?.includes('action')) return '☀️';
  return '🛡️';
}

// Once per game? Night roles say so in night.once; day roles (Gunner, Jammer, Cuckoo) only in their ability text.
export const isOnce = (r) => !!r?.night?.once || /once per game/i.test(r?.ability || '');

// The evil team as everyone sees it: the demon first, then seat order. The Method Actor's made-up team and a real
// team then look the same. seatOf(id) is the seat index (state.players.findIndex).
export function sortTeam(list, seatOf) {
  const seat = (m) => {
    const i = seatOf(m.id);
    return i < 0 ? Infinity : i;
  };
  return [...(list || [])].sort((a, b) => (b.parasite ? 1 : 0) - (a.parasite ? 1 : 0) || seat(a) - seat(b));
}

// The role flip at the start of a game: play it once per game per player. Reads ONLY s.code, s.gameId, s.phase,
// s.isReplay and you.id / role / isCaptain / isSpectator / alive.
export function flipPlan(seen, s) {
  const you = s?.you;
  if (!you || you.isCaptain || you.isSpectator || !you.role || you.alive === false) return null;
  if (s.isReplay || s.phase === 'lobby' || s.phase === 'ended') return null;
  const key = `${s.code}#${s.gameId}#${you.id}`;
  if (seen?.[key]) return null;
  return { key, role: you.role };
}

// Remember a flip that has played (keeps the newest 12).
export function remember(seen, key, role) {
  const out = { ...(seen || {}) };
  delete out[key];
  out[key] = role;
  const keys = Object.keys(out);
  for (const k of keys.slice(0, Math.max(0, keys.length - 12))) delete out[k];
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Info notes as pictures (see infotile.js). The head icon for a note's kind: its role, or one of these.
const KIND_ICON = { evil: EVIL, fever: '🤒', system: '⚡', array: '📡', shield: '🛡️', blacksmith: '⚒️', offer: '✉️', twin: '👯' };
export function noteKindIcon(kind, roleIcon) {
  return roleIcon || KIND_ICON[kind] || '📜';
}

export const noteNight = (n) => (n?.night ? `🌙${n.night}` : '⭐');

const YES = '✅';
const NO = '❌';
const num = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
const bool = (v) => (typeof v === 'boolean' ? v : null);

// What each kind of note draws: [players shown, separator between them, result glyphs]. Return null when a field is
// missing or has the wrong type, so the tile falls back to words. (True and false notes carry the same fields.)
const BODY = {
  comms: oneOfTwo, archivist: oneOfTwo, security: oneOfTwo, mentor: oneOfTwo, coroner: oneOfTwo, blackbox: oneOfTwo,
  palmreader: (i, L) => (i.shown?.length === 2 ? [i.players, '', [L.role(i.shown[0]), '/', L.role(i.shown[1])]] : null),
  scanner: (i, L) => yesNo(i, (v) => [i.players, '+', [L.demon, v ? YES : NO]]),
  quartermaster: (i) => yesNo(i, (v) => [i.players, '+', [v ? '🤝 =' : '⚔️ ≠']]),
  seer: (i) => yesNo(i, (v) => [i.players, '', [v ? '🗡️' : '🛡️']]),
  tracer: (i) => count(i, (v) => [i.players, '+', [`${v} 🤒`]]),
  sniffer: (i) => count(i, (v) => [i.players, '+', [`${v} 🤒`]]),
  stagehand: (i) => count(i, (v) => [i.players, '+', [`${v} 👁️`]]),
  cupbearer: (i) => count(i, (v) => [i.players, '+', [`${v} ${EVIL}`]]),
  engineer: (i) => count(i, (v) => [i.players, '+', [`${v} ${EVIL}`]]),
  navigator: (i) => count(i, (v) => [[], '', [`${v} ${EVIL}🤝${EVIL}`]]),
  diagnostics: (i) => count(i, (v) => [[], '', [`${v} ⚠️`]]),
  tickettaker: (i, L) => yesNo(i, (v) => [[], '', [L.demon, '🗳️', v ? YES : NO]]),
  barker: (i) => yesNo(i, (v) => [[], '', [EVIL, '☝️', v ? YES : NO]]),
  sensor: (i) => yesNo(i, (v) => [[], '', ['🤒', v ? '🚨' : '😴']]),
  pathfinder: (i, L) => (Array.isArray(i.rooms) ? [i.players, '', i.rooms.length ? i.rooms.map((r) => L.room(r) || '🚪') : ['🚫']] : null),
  conspiracy: (i, L) => [i.players, '', [L.demon, '‼️']],
  pathologist: (i, L) => [i.players, '/', [L.demon]],
  pickpocket: (i) => [i.players, '', ['👀']],
};
function oneOfTwo(i, L) {
  return i.zero ? [[], '', ['0 🕵️']] : [i.players, '/', [L.role(i.learned)]];
}
function yesNo(i, f) {
  const v = bool(i.value);
  return v == null ? null : f(v);
}
function count(i, f) {
  const v = num(i.value);
  return v == null ? null : f(v);
}
// Notes whose words ARE the content (a copied message) keep their sentence on show under the pictures.
const KEEP_TEXT = new Set(['pickpocket']);

// The tile body for note n, or null for "words only". L = { player(id) → player|null, role(id) → icon|undefined,
// room(id) → icon|undefined, demon: glyph }. Falls back ONLY when the note has no info, the kind is not drawn, or a
// player/role/field does not resolve (a player who left): never because of anything to do with truth.
export function noteParts(n, L) {
  const i = n?.info;
  const draw = i && typeof i === 'object' && Object.hasOwn(BODY, n.kind) ? BODY[n.kind] : null;
  if (!draw) return null;
  const out = draw(i, L);
  if (!out) return null;
  const [ids, sep, result] = out;
  if (!Array.isArray(ids) || ids.some((id) => !L.player(id))) return null;
  if (!result.length || result.some((g) => g == null || g === '')) return null;
  return { players: [...ids], sep, result, keepText: KEEP_TEXT.has(n.kind) };
}

export const DRAWN_KINDS = Object.keys(BODY);

// "Previously on No More Space…": yesterday as at most 5 picture beats, read ONLY from the public day log (the
// same entries the Day log tab shows everyone). No viewer, role or "you" argument, so the strip is identical for
// every player. Last night's deaths are not repeated: the dawn already shows them as big tokens.
export const RECAP_SURVIVE = { net: '🤸', jam: '🤝', rigged: '🔧', 'leech-hold': '🩸' }; // same icons as the dusk title card
const DAY_DEATH = { poison: '☠️', leech: '🩸' };
export function recapBeats(log, day) {
  const y = day - 1;
  const dawn = [...(log || [])].reverse().find((e) => e.k === 'dawn' && e.day === day);
  const onTokens = new Set(dawn?.deaths || []); // already on screen as the dawn's obit tokens
  const beats = [];
  const claims = new Map();
  // replays saved before round 12 logged 0 votes on the airlock line (the kill cleared the block first): fall back
  // to the biggest public vote count against that player yesterday
  const voted = new Map();
  for (const e of log || []) if (e.day === y && e.k === 'vote') voted.set(e.t, Math.max(voted.get(e.t) || 0, e.votes || 0));
  for (const e of log || []) {
    if (e.day !== y) continue;
    if (e.k === 'claim') {
      claims.delete(e.id); // the latest claim wins, newest last
      claims.set(e.id, e.role);
    } else if (e.k === 'airlock') beats.push({ k: 'airlock', icon: '🚪', ids: [e.id], votes: e.votes || voted.get(e.id) || 0, unmask: e.unmask || null });
    else if (e.k === 'sentinel') beats.push({ k: 'sentinel', icon: '⚡', ids: [e.id], badge: '💀' });
    else if (e.k === 'noexec') beats.push({ k: 'noexec', icon: '🚪', ids: [], badge: '🤷' });
    else if (RECAP_SURVIVE[e.k]) beats.push({ k: 'survive', cause: e.k, icon: '🚪', ids: [e.id], badge: RECAP_SURVIVE[e.k], votes: e.votes });
    else if (e.k === 'shot') beats.push({ k: 'shot', icon: '🔫', ids: [e.a, e.t], hit: !!e.hit, badge: e.hit ? '💀' : '💨' });
    else if (DAY_DEATH[e.k] && e.phase !== 'night' && !onTokens.has(e.id)) beats.push({ k: 'death', cause: e.k, icon: DAY_DEATH[e.k], ids: [e.id], badge: '💀' });
    else if (e.k === 'star' && e.good && e.phase !== 'night' && !onTokens.has(e.t)) beats.push({ k: 'death', cause: 'star', icon: '🌠', ids: [e.t], badge: '💀' });
  }
  const c = claims.size ? [{ k: 'claims', icon: '📣', claims: [...claims].slice(-3).map(([id, role]) => ({ id, role })) }] : [];
  return [...c, ...beats].slice(-5); // the claims beat drops first; the dusk beat (last in the log) always stays
}
