// Controller: scenes, presentation queue, AI pacing, dialogs, input, save/load and window.__game.
import { SPACES, DISTRICTS, DISTRICT_ORDER, LOTS_BY_D, MONTHS, PERSONAS, PERSONA_KEYS, LEVELS, LEVEL_KEYS, TOKENS, CARD, RULES, isRow, OWNABLE } from './data.js';
import * as E from './engine.js';
import { aiAction } from './ai.js';
import * as R from './render.js';
import { audio, haptic, DICE_MS, DICE_BOUNCES, unlock, suspendAudio, sfx, holdAudio, setMood, setCrowd, applyAudio, audioList, audioRender, audioState } from './audio.js';
import { art, loadArt, warmCards } from './art.js';
import { ART_LIST } from './art-list.js';
import * as B from './board3d.js';
import { qs, esc, money, deedHtml, cardHtml, seasonHtml, helpHtml, aboutHtml, peekHtml, whyLines, endingStory, resigned, historyChart, lotLabel, artSrc, spaceArt, GOAL_TEXT } from './ui.js';
import { CAREER_KEY, CAREER_VERSION, ACH, ACH_BY_ID, FELTS, FELT_BY_ID, feltOpen, blankCareer, cleanCareer, localDate, playAchievements, recordGame, unlockFelts, dailySeed, dailyStreak } from './career.js';

const $ = qs;
const SAVE = 'hs-barons-save-v1', SETS = 'hs-barons-settings-v1';
const store = {
  get(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { if (k === SAVE && G.saveLocked) return false; try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  remove(k) { if (k === SAVE && G.saveLocked) return false; try { window.localStorage.removeItem(k); return true; } catch (e) { return false; } },
  // Can this browser keep anything at all? (private windows and blocked site data cannot)
  works() { try { const k = 'hs-barons-probe'; window.localStorage.setItem(k, '1'); window.localStorage.removeItem(k); return true; } catch (e) { return false; } },
};
const NOSAVE_TOAST = 'Saving is off: a reload will lose this game.';
const NOSAVE_NOTE = 'Saving is off in this browser, so your progress will not be kept. You can still play.';
// A saved game written by a newer version of the game is never written over: this visit plays from defaults and is not saved (C4-01).
const NEWER_TOAST = 'This visit is not being saved: the saved game here comes from a newer version.';
const NEWER_NOTE = 'This visit is not being saved: the saved game here comes from a newer version of the game, so this version leaves it alone. You can still play.';
const saveNote = () => (G.saveLocked ? NEWER_NOTE : G.noSave ? NOSAVE_NOTE : '');

const G = {
  s: null, scene: 'title', back: null, settings: { sound: true, vol: 0.35, sfx: true, music: true, amb: true, mvol: 0.7, avol: 0.7, motion: 'system', text: 1, theme: 'auto', ai: 'normal', autoEnd: false, haptics: null, felt: 'green', tipsSeen: null, tipsDone: [] },
  career: null, careerLocked: false, gameRes: null, news: [], tipsOn: false, input: 'mouse', coach: { rent: false, month: false, turns: 0, shown: null, key: '', timer: 0 },
  noSave: false, noSaveTold: false, saveLocked: false, queue: [], busy: false, anim: 0, aiTimer: 0, aiPaused: false, hidden: false, stale: false, fast: false, rush: false, waitingOk: false,
  undo: [], dialog: null, dialogRender: null, dialogClosedAt: -1e9, nextSeed: null, lastSetup: null, helpTab: 'rules', setup: null, liveBuf: [], logSeen: 0,
};
window.__G = G;

// ---------- settings ----------
const TEXT_SIZES = [1, 1.25, 1.5];
function loadSettings() {
  const had = store.get(SETS) !== null || store.get(SAVE) !== null || store.get(CAREER_KEY) !== null; // a player who has been here before is not a newcomer
  try { const o = JSON.parse(store.get(SETS) || '{}'); if (o && typeof o === 'object' && !Array.isArray(o)) Object.assign(G.settings, o); } catch (e) { /* defaults */ }
  const st = G.settings;
  if (typeof st.tipsSeen !== 'boolean') st.tipsSeen = had; // first-run tips (S2-02): an older save never sees them unless it asks
  st.tipsDone = Array.isArray(st.tipsDone) ? st.tipsDone.filter((x) => typeof x === 'string').slice(0, 20) : [];
  if (typeof st.felt !== 'string' || !feltOpen(G.career, st.felt)) st.felt = 'green'; // a felt that is not open falls back to the original // the sound fields added with music and ambience: a missing or damaged one falls back to its default
  for (const k of ['sfx', 'music', 'amb']) if (typeof st[k] !== 'boolean') st[k] = true;
  if (typeof st.haptics !== 'boolean') st.haptics = matchMedia('(pointer: coarse)').matches; // Vibration: on for a touch device, off elsewhere, until the player says
  if (typeof st.autoEnd !== 'boolean') st.autoEnd = false; // an option added later: off, as the game has always played
  // a stored value that is not one the controls offer falls back to the default, so a hand-edited or damaged record cannot reach the CSS or the gain (S6-09)
  if (typeof st.sound !== 'boolean') st.sound = true;
  if (!TEXT_SIZES.includes(st.text)) st.text = 1;
  for (const [k, ok, dflt] of [['motion', ['system', 'reduce', 'full'], 'system'], ['theme', ['auto', 'light', 'dark'], 'auto'], ['ai', Object.keys(AI_THINK), 'normal']]) if (!ok.includes(st[k])) st[k] = dflt;
  if (typeof st.vol !== 'number' || !(st.vol >= 0 && st.vol <= 1)) st.vol = 0.35;
  for (const k of ['mvol', 'avol']) if (typeof st[k] !== 'number' || !(st[k] >= 0 && st[k] <= 1)) st[k] = 0.7;
  applySettings();
}
function saveSettings() { store.set(SETS, JSON.stringify(G.settings)); applySettings(); }
function applySettings() {
  const st = G.settings;
  audio.on = !!st.sound; audio.vol = st.vol; audio.sfx = st.sfx; audio.music = st.music; audio.amb = st.amb; audio.mvol = st.mvol; audio.avol = st.avol; audio.haptics = !!st.haptics; audio.still = reduced(); applyAudio();
  R.view.feltC = st.felt !== 'green' && FELT_BY_ID[st.felt] ? FELT_BY_ID[st.felt].c : null;
  document.documentElement.style.setProperty('--ts', st.text);
  const dark = st.theme === 'dark' || (st.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.body.classList.toggle('theme-dark', dark);
  document.body.classList.toggle('reduce', reduced());
  R.view.theme = dark ? 'dark' : 'light'; R.view.cacheKey = '';
  if (B.B3.on) B.setTheme(R.view.theme);
  B.B3.instant = reduced();
  const sb = $('#b-sound'); if (sb) { sb.innerHTML = soundIcon(st.sound); sb.setAttribute('aria-label', st.sound ? 'Sound on (click to mute)' : 'Sound off (click to unmute)'); }
  requestAnimationFrame(layout);
}
const reduced = () => G.settings.motion === 'reduce' || (G.settings.motion === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches);
const soundIcon = (on) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/>${on ? '<path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>' : '<path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'}</svg>`;
// AI pacing (S1-03). The Normal think time was 650 ms; the rival's card was held 2200 ms (now AI_CARD_HOLD). Skip ahead
// (G.rush) runs the rest of the rivals' turns with no waits and no animation, until the human acts again.
const AI_THINK = { normal: 400, fast: 220, instant: 0 }, AI_CARD_HOLD = { normal: 1500, other: 900 };
const aiDelay = () => (G.fast || G.rush ? 0 : AI_THINK[G.settings.ai] ?? AI_THINK.normal);
const animOn = () => !G.fast && !reduced() && !G.skip && !G.rush;

// ---------- career: records, achievements, felts (S3-02) ----------
// The record lives in its own key. A record written by a newer version is left alone (nothing here writes over it).
function loadCareer() {
  let raw = null;
  try { raw = JSON.parse(store.get(CAREER_KEY) || 'null'); } catch (e) { raw = null; }
  G.careerLocked = !!(raw && typeof raw === 'object' && Number.isFinite(raw.v) && raw.v > CAREER_VERSION);
  G.career = cleanCareer(G.careerLocked ? null : raw);
}
function saveCareer() { if (!G.careerLocked) store.set(CAREER_KEY, JSON.stringify(G.career)); }
// After every action: achievements the events and the table have earned, and, once, the finished game.
function afterAction(events) {
  const s = G.s;
  if (!s || G.careerLocked) return;
  const today = localDate(), res = G.gameRes || (G.gameRes = { records: [], earned: [], unlocked: [] });
  const ach = playAchievements(G.career, s, events, today);
  let end = null;
  if (s.ended && !s.rec) { s.rec = true; end = recordGame(G.career, s, today); if (end.counted) { ach.push(...end.earned); res.records.push(...end.records); if (end.daily) res.daily = end.daily; } }
  const unl = [...(end && end.counted ? end.unlocked : []), ...unlockFelts(G.career, today)];
  if (!ach.length && !unl.length && !(end && end.counted)) return;
  res.earned.push(...ach); res.unlocked.push(...unl);
  saveCareer();
  for (const id of ach) G.news.push(`Achievement: ${ACH_BY_ID[id].name}`);
  for (const id of unl) G.news.push(`Unlocked: ${FELT_BY_ID[id].name} felt`);
}
// Said once the moves have been shown, so it is not buried by the news of the move itself.
function showNews() {
  if (!G.news.length) return;
  const msg = G.news.join(' · '); G.news = [];
  if (G.s && G.s.ended) return;
  sfx('ach'); toast(msg, 2600); announce(msg);
}

// ---------- first-run coach (S2-02) ----------
// A strip above the action bar teaches one idea at a time in play: the goal, then Roll, Buy or Auction, End turn, and the
// first rent, the first time Manage can build and the first season change. Each idea ends when the player does what it
// says, taps it, or after a while. A player with an earlier save is not shown it unless they ask (Settings).
const GOAL_TIP = 'Goal: bankrupt the others, or hold the most net worth.';
const tapWord = () => (G.input === 'touch' ? 'Tap' : 'Click');
const TIPS = [
  { id: 'goal', ttl: 6500, when: () => true, text: () => GOAL_TIP },
  { id: 'roll', ttl: 15000, hi: 'R', acts: ['roll'], when: (s, h) => !!h && s.phase === 'roll', text: () => (G.input === 'key' ? 'Press R to roll the dice and move.' : `${tapWord()} Roll to throw the dice and move.`) },
  { id: 'buy', ttl: 15000, hi: 'B', acts: ['buy', 'decline'], when: (s, h) => !!h && s.phase === 'buy', text: () => (G.input === 'key' ? 'Press B to buy this lot, or A to auction it.' : `${tapWord()} Buy to own this lot, or Auction to let all bid.`) },
  { id: 'end', ttl: 15000, hi: 'E', acts: ['end'], when: (s, h) => !!h && s.phase === 'post' && !s.again, text: () => (G.input === 'key' ? 'Press E to end your turn.' : `${tapWord()} End turn when you are done.`) },
  { id: 'rent', ttl: 10000, when: () => G.coach.rent, text: () => 'Landing on a lot someone owns means paying its owner rent.' },
  { id: 'build', ttl: 14000, hi: 'M', when: (s, h) => !!h && can('build'), text: () => (G.input === 'key' ? 'You own a whole district: press M to build.' : `You own a whole district: ${tapWord().toLowerCase()} Manage to build.`) },
  { id: 'season', ttl: 10000, when: () => G.coach.month, text: () => 'Seasons change rents: green ▲ is up, red ▼ is down.' },
];
const coachActive = () => G.tipsOn && !G.settings.tipsSeen && !!G.s && G.scene === 'game' && !G.s.ended && G.s.players.some((p) => p.kind === 'human');
function coachWanted() {
  const done = new Set(G.settings.tipsDone), h = humanActor();
  return TIPS.find((x) => !done.has(x.id) && x.when(G.s, h)) || null;
}
function coachDone(id) {
  if (!G.tipsOn || G.settings.tipsSeen || !TIPS.some((x) => x.id === id) || G.settings.tipsDone.includes(id)) return;
  G.settings.tipsDone.push(id);
  if (TIPS.every((x) => G.settings.tipsDone.includes(x.id))) G.settings.tipsSeen = true;
  saveSettings(); coachRender();
}
// The human did something: the tips that describe it are done.
function coachAction(type) {
  if (!coachActive()) return;
  for (const x of TIPS) if (x.acts && x.acts.includes(type)) coachDone(x.id);
  if (type === 'roll') coachDone('goal');
  if (type === 'end' && ++G.coach.turns >= 10) { G.settings.tipsSeen = true; saveSettings(); coachRender(); } // ten turns in: they know the table
}
function coachRender() {
  const el = $('#coach'); if (!el) return;
  const C = G.coach;
  if (!coachActive()) {
    clearTimeout(C.timer); C.timer = 0; C.shown = null; C.key = '';
    if (!el.hidden) { el.hidden = true; el.innerHTML = ''; document.querySelectorAll('.coachhi').forEach((b) => b.classList.remove('coachhi')); if (G.scene === 'game') { G.h3d = null; layout(); } }
    return;
  }
  const x = coachWanted(), text = x ? x.text() : GOAL_TIP, key = (x ? x.id : '') + '|' + text;
  if (el.hidden) el.hidden = false;
  if (C.key !== key) {
    C.key = key; clearTimeout(C.timer); C.timer = 0;
    el.innerHTML = `<button type="button" class="coach-text${x ? '' : ' quiet'}" ${x ? `data-tip="${x.id}" aria-label="${esc(text)} Tap to dismiss."` : 'tabindex="-1"'}>${esc(text)}</button><button type="button" class="btn coach-skip" data-skip-tips>Skip tips</button>`;
    if (x) { C.shown = x.id; C.timer = setTimeout(() => coachDone(x.id), x.ttl); announce(text); } else C.shown = null;
  }
  document.querySelectorAll('.coachhi').forEach((b) => b.classList.remove('coachhi'));
  if (x && x.hi) { const b = document.querySelector(`#actions .btn[data-key="${x.hi}"]:not(:disabled)`); if (b) b.classList.add('coachhi'); }
}
function onCoachClick(ev) {
  const b = ev.target.closest('button'); if (!b) return;
  if (b.dataset.tip) coachDone(b.dataset.tip);
  else if (b.dataset.skipTips != null) { G.settings.tipsSeen = true; saveSettings(); coachRender(); }
}

// ---------- layout and drawing ----------
const narrow = () => matchMedia('(max-width: 820px) and (min-height: 521px), (max-aspect-ratio: 1/1)').matches;
function layout() {
  if (G.scene !== 'game') return;
  const wrap = $('#boardwrap'), dpr = Math.min(3, window.devicePixelRatio || 1);
  // the table's side and top padding (wider on Android, where the side edges belong to the Back gesture: see html.android)
  const pad = getComputedStyle($('#app')), padX = parseFloat(pad.paddingLeft) + parseFloat(pad.paddingRight), padY = parseFloat(pad.paddingTop) + parseFloat(pad.paddingBottom);
  let W, H;
  if (narrow()) {
    W = Math.min(window.innerWidth - padX, 640);
    const hh = (q) => { const e = $(q); return e ? e.offsetHeight : 0; };
    const panelNeed = Math.max(200, hh('#turnbar') + hh('#event') + hh('#coach') + Math.max(hh('#actions'), 96) + hh('#players') + 18);
    H = Math.max(W, Math.min(W * 1.45, window.innerHeight - hh('#topbar') - panelNeed - 26));
    // the 3D table keeps one height per screen size and game: a new face height means a new texture and slab, so it
    // must not follow the panel as the turn bar's text changes
    // (only once the panel is fully drawn, or the first measure misses the baron cards)
    if (B.B3.on && G.s && $('#players').children.length === G.s.players.length) { const k = `${window.innerWidth}x${window.innerHeight}:${padX}:${G.s.players.length}`; if (G.h3d?.k === k) H = G.h3d.H; else G.h3d = { k, H }; }
    wrap.style.height = H + 'px';
  } else {
    wrap.style.height = '';
    const avail = Math.min(window.innerHeight - padY, window.innerWidth - padX - 14 - 380);
    // at least 300 px, but never taller than the window: a phone on its side in the site player (863x256) had the board
    // 22 px off the top and the bottom
    W = H = matchMedia('(max-width: 820px) and (max-height: 520px)').matches
      ? Math.min(wrap.clientWidth, wrap.clientHeight)
      : Math.max(Math.min(300, window.innerHeight - padY), avail);
  }
  if (B.B3.on) {
    // the face texture: phones draw the same tall, phone-sized layout as the 2D board (names sized for a phone),
    // 2048 device px across; wide screens draw a 2048 board
    const L = narrow() ? Math.round(W * 0.95) : B.S, LH = narrow() ? Math.round(L * H / W * 0.92) : B.S; // a little shorter than the view, so the board fills the width
    if (R.view.W !== L || R.view.H !== LH) { R.resize(L, LH, B.S / L); R.view.cacheKey = ''; B.setFace(); }
    const gd = Math.min(narrow() ? 1.5 : 2, dpr);
    if (Math.abs(B.B3.W - W) > 0.5 || Math.abs(B.B3.H - H) > 0.5 || B.B3.dpr !== gd) B.resize(Math.floor(W), Math.floor(H), gd);
  } else if (Math.abs(R.view.W - W) > 0.5 || Math.abs(R.view.H - H) > 0.5 || R.view.dpr !== dpr) { R.resize(W, H, dpr); R.view.cacheKey = ''; }
  draw();
}
let drawQueued = false;
function paint() { if (B.B3.on) B.render(G.s); else R.draw(G.s); }
function draw() { if (drawQueued) return; drawQueued = true; requestAnimationFrame(() => { drawQueued = false; if (G.scene === 'game') { paint(); if (B.camBusy()) camLoop(); } }); }
// Keeps frames coming while the 3D camera eases (counts as an animation for isIdle). It paints only when no other
// animation loop is painting this frame, so the table is not drawn twice.
function camLoop() {
  if (G.camLoop || !B.B3.on) return;
  G.camLoop = true; G.anim++;
  const tick = () => { if (G.anim === 1) paint(); if (B.camBusy() && B.B3.on) requestAnimationFrame(tick); else { G.camLoop = false; G.anim--; } };
  requestAnimationFrame(tick);
}

function animate(dur, fn) {
  if (!animOn() || dur <= 0) { fn(1); draw(); return Promise.resolve(); }
  G.anim++;
  return new Promise((res) => {
    const t0 = performance.now();
    const tick = (now) => {
      const p = G.skip ? 1 : Math.min(1, (now - t0) / dur);
      fn(p); paint(); if (B.camBusy()) camLoop();
      if (p < 1) requestAnimationFrame(tick); else { G.anim--; res(); }
    };
    requestAnimationFrame(tick);
  });
}
const sleep = (ms) => (ms > 0 && !G.fast && !G.skip && !G.rush ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

// ---------- live region and toasts ----------
function announce(t) { G.liveBuf.push(t); clearTimeout(announce.t); announce.t = setTimeout(() => { $('#live').textContent = G.liveBuf.slice(-4).join(' '); G.liveBuf = []; }, 60); }
// During play, news goes to the event slip in the panel (never over the board); elsewhere a floating toast. A note about
// the browser rather than the game (float) floats in play too.
function toast(t, ms = 1600, float = false) {
  if (G.scene === 'game' && !float && !t.startsWith('Switched')) { const ev = $('#event'); ev.textContent = t; ev.classList.add('on'); return; }
  const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), G.fast ? 300 : ms); }
function flushLog() {
  if (!G.s) return;
  const L = G.s.log, from = Math.max(0, Math.min(G.logSeen, L.length));
  const fresh = L.slice(from); G.logSeen = L.length;
  if (fresh.length) announce(fresh.join(' '));
  const ol = $('#log');
  ol.innerHTML = L.slice(-60).map((t) => `<li>${esc(t)}</li>`).join('');
  ol.scrollTop = ol.scrollHeight;
}

// ---------- saving ----------
// The one place the game writes its save. When the browser refuses, the player is told once (S6-10); the title and the
// menu keep saying so.
function saveGame() {
  if (G.saveLocked) return false;
  const ok = store.set(SAVE, JSON.stringify(G.s));
  if (!ok) G.noSave = true;
  return ok;
}
function noSaveNote() {
  if (!(G.saveLocked || G.noSave) || G.noSaveTold || G.scene !== 'game') return;
  const msg = G.saveLocked ? NEWER_TOAST : NOSAVE_TOAST;
  G.noSaveTold = true; toast(msg, 4200); announce(msg);
}

// ---------- performing actions ----------
// Take back (S2-20): each build, sale, mortgage or lift a human makes in Manage is kept as the game before it, so a mis-tap can be
// undone, a few steps back. Any other move (a roll, a trade, ending the turn) or a rival's move closes the way back.
const UNDOABLE = { build: 'build', sell: 'sale', mortgage: 'mortgage', unmortgage: 'lift' }, UNDO_DEPTH = 8;
function undoLast() {
  const u = G.undo[G.undo.length - 1];
  if (!u || !G.s || G.busy || G.stale || !humanActor()) return; // the step stays when the way back is shut (C4-11)
  G.undo.pop();
  G.s = JSON.parse(u.snap); G.logSeen = G.s.log.length; R.view.drop = {}; R.view.puffs = [];
  saveGame(); sfx('close'); announce(`Took back the ${u.what} on ${u.where}.`);
  refresh();
}
function perform(action) {
  if (!G.s || G.s.ended && action.type !== 'noop') return { ok: false, error: 'no game' };
  if (G.stale) return { ok: false, error: 'saved game changed in another tab' };
  const byHuman = !!humanActor();
  const before = byHuman && UNDOABLE[action.type] && (G.s.phase === 'roll' || G.s.phase === 'post') ? JSON.stringify(G.s) : null;
  const r = E.apply(G.s, action);
  if (!r.ok) { sfx('error'); return r; }
  if (G.s.ended) disarmBackGuard(); // a finished game has nothing left to lose, so Back leaves at once
  if (before) { G.undo.push({ snap: before, what: UNDOABLE[action.type], where: SPACES[action.space].name }); if (G.undo.length > UNDO_DEPTH) G.undo.shift(); } else G.undo = [];
  if (byHuman) { G.rush = false; coachAction(action.type); }
  if (action.type === 'roll' && B.B3.on) viewReset(); // the camera follows the move again
  afterAction(r.events);
  // Keep moving tokens at their old place until their move animation runs.
  for (const e of r.events) if (e.t === 'move' && !R.view.tokens[e.pid]) R.view.tokens[e.pid] = R.slot(e.from, e.pid);
  if (r.events.some((e) => e.t === 'roll')) R.view.dice.pending = true;
  G.queue.push(...r.events);
  saveGame();
  pump();
  return { ok: true, events: r.events.length };
}

async function pump() {
  if (G.busy) return;
  G.busy = true;
  if (G.scene === 'game' && G.s) { renderActions(); const sub = document.querySelector('#turnbar .sub'); if (sub && animOn()) sub.textContent = 'Moving…'; }
  while (G.queue.length) {
    const e = G.queue.shift();
    try { await present(e); } catch (err) { console.warn(err); }
  }
  G.busy = false; G.skip = false;
  R.view.dice.pending = false;
  showNews(); noSaveNote();
  if (B.B3.on) { if (B.B3.follow) { B.unfocus(); camLoop(); } if (B.slowFrames()) fallback2D('slow'); }
  flushLog();
  refresh();
  schedule();
}

function pop(pid, amount) {
  if (!animOn() || pid == null || pid < 0 || !amount) return;
  const p = G.s.players[pid]; if (!p || p.out) return;
  const at = R.view.tokens[pid] || R.slot(p.pos, pid);
  R.view.pops.push({ x: at.x, y: at.y - R.tokenR() * 1.4, text: (amount > 0 ? '+' : '−') + money(Math.abs(amount)).replace('−', ''), good: amount > 0, t0: performance.now(), dur: 900 });
  fxLoop();
}
function fxLoop() {
  if (G.popLoop) return;
  G.popLoop = true; G.anim++;
  const tick = () => { paint(); if (R.view.pops.length || R.view.coins.length || R.view.puffs.length) requestAnimationFrame(tick); else { G.popLoop = false; G.anim--; draw(); } };
  requestAnimationFrame(tick);
}
// Coins fly from payer to payee (-1 = the bank, at the centre of the map).
function coins(from, to, amount) {
  if (!animOn() || !amount) return;
  const at = (pid) => { if (pid == null || pid < 0) { const h = R.diceHome(); return { x: h.x, y: h.y - h.size }; } const p = G.s.players[pid]; if (!p || p.out) return null; const q = R.view.tokens[pid] || R.slot(p.pos, pid); return { x: q.x, y: q.y - R.tokenR() }; };
  const A = at(from), B = at(to); if (!A || !B) return;
  const n = Math.max(2, Math.min(7, Math.round(Math.log2(amount / 10 + 1) * 1.6))), now = performance.now();
  for (let k = 0; k < n; k++) R.view.coins.push({ x0: A.x + (k % 3 - 1) * 4, y0: A.y, x1: B.x + (k % 2 ? 3 : -3), y1: B.y, t0: now, delay: k * 70, dur: 520, k });
  fxLoop();
}
// Dice are thrown from the near edge of the map, tumble through pre-rendered frames, bounce and settle.
function throwDice(a, b) {
  const D = R.view.dice, h = R.diceHome();
  if (!animOn()) { D.a = a; D.b = b; D.pos = null; D.tumbling = false; draw(); return Promise.resolve(); }
  const side = Math.random() < 0.5 ? -1 : 1, start = [{ x: h.x + side * h.gap * 4, y: h.y + h.gap * 3.2 }, { x: h.x + side * h.gap * 3.2, y: h.y + h.gap * 3.8 }];
  const end = [{ x: h.x - h.gap + (Math.random() - 0.5) * h.gap * 0.6, y: h.y + (Math.random() - 0.5) * h.gap * 0.5 }, { x: h.x + h.gap + (Math.random() - 0.5) * h.gap * 0.6, y: h.y + (Math.random() - 0.5) * h.gap * 0.6 }];
  const rot = [Math.random() - 0.5, Math.random() - 0.5];
  D.yawA = Math.random() < 0.5 ? 0 : 1;
  return animate(DICE_MS, (p) => {
    const e = 1 - Math.pow(1 - p, 3);
    D.tumbling = p < 0.82; D.frame = Math.floor(p * 26);
    D.pos = [0, 1].map((k) => {
      const q = Math.max(0, Math.min(1, (p - k * 0.04) / 0.96)), ee = 1 - Math.pow(1 - q, 3);
      const bounce = Math.abs(Math.sin(q * Math.PI * DICE_BOUNCES)) * (1 - q) * h.size * 1.8;
      return { x: start[k].x + (end[k].x - start[k].x) * ee, y: start[k].y + (end[k].y - start[k].y) * ee, lift: bounce, rot: rot[k] * (1 - e) * 6 + rot[k] * 0.4 };
    });
    if (p >= 1) { D.a = a; D.b = b; D.tumbling = false; } else if (p > 0.82) { D.a = a; D.b = b; }
  }).then(() => { D.tumbling = false; D.a = a; D.b = b; draw(); });
}

// Where a baron's cues sit in the stereo field: seats spread left to right (never past 0.6); a lone human is centred.
function seatPan(pid) {
  const s = G.s; if (!s || pid == null || pid < 0 || s.players.length < 2) return 0;
  const humans = s.players.filter((p) => p.kind === 'human');
  if (humans.length === 1 && s.players[pid].kind === 'human') return 0;
  return (pid / (s.players.length - 1) * 2 - 1) * 0.6;
}
// A rival's cues carry its voice (S5-19): the persona sets the pitch and the tone of what it does.
const voiceOf = (pid) => { const p = G.s && pid != null ? G.s.players[pid] : null; return p && p.kind === 'ai' ? p.persona : undefined; };
const cue = (name, pid, o = {}) => sfx(name, { pan: seatPan(pid), persona: voiceOf(pid), ...o });
const isHuman = (pid) => !!G.s && pid >= 0 && !!G.s.players[pid] && G.s.players[pid].kind === 'human';
// Coins and bids climb a little with the sum: about a semitone for each doubling, from $100, within -3 to +5.
const sumPitch = (amount) => Math.max(-3, Math.min(5, Math.log2(Math.max(10, amount) / 100)));

// The sting for the end (S3-19): the fanfare when a person won (or nobody was playing), the falling motif when a rival took the Row from the humans.
const endingCue = (s) => (s.players.some((p) => p.kind === 'human') && s.players[s.winner].kind !== 'human' ? 'bust' : 'fanfare');

async function present(e) {
  const s = G.s, P = (id) => s.players[id];
  switch (e.t) {
    case 'roll': {
      cue('dice', e.pid);
      const [a, b] = e.dice;
      await throwDice(a, b);
      break;
    }
    case 'move': {
      const k = e.pid;
      if (B.B3.on && animOn()) { B.track(k, narrow() ? 0.5 : 0.72); camLoop(); }
      if (e.jump || e.steps <= 0) {
        const from = R.view.tokens[k] || R.slot(e.from, k), to = R.slot(e.to, k);
        await animate(e.steps === 0 && e.to === e.from ? 0 : 380, (p) => { R.view.tokens[k] = { x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p, lift: Math.sin(p * Math.PI) * 20 }; });
      } else {
        const per = Math.min(150, 1500 / e.steps);
        for (let st = 0; st < e.steps; st++) {
          const a = (e.from + st) % 32, b = (e.from + st + 1) % 32, A = R.slot(a, k), B = R.slot(b, k);
          await animate(per, (p) => { R.view.tokens[k] = { x: A.x + (B.x - A.x) * p, y: A.y + (B.y - A.y) * p, lift: Math.sin(Math.min(1, p / 0.85) * Math.PI) * R.tokenR() * 1.1, squash: p > 0.85 ? Math.sin((p - 0.85) / 0.15 * Math.PI) * 0.16 : 0 }; });
          if (animOn()) cue('step', k, { i: st, n: e.steps });
        }
      }
      // a card or the Jury may send the token on again: hold it here (not at its final space) until that move runs
      R.view.tokens[k] = G.queue.some((q) => q.t === 'move' && q.pid === k) ? R.slot(e.to, k) : undefined;
      R.view.flash = e.to; draw();
      break;
    }
    case 'land': cue('land', e.pid); if (isHuman(e.pid)) haptic('land'); R.view.flash = e.space; draw(); break;
    case 'paid': if (e.why === 'rent') { G.coach.rent = true; pop(e.from, -e.amount); pop(e.to, e.amount); coins(e.from, e.to, e.amount); } else { cue('tax', e.from); pop(e.from, -e.amount); coins(e.from, -1, e.amount); } break;
    case 'payday': pop(e.pid, e.amount - e.ground); coins(-1, e.pid, e.amount); cue('coin', e.pid, { pitch: sumPitch(e.amount) }); toast(`${P(e.pid).name}: Payday +${money(e.amount - e.ground)}`); break;
    // rent is two sounds: money out is the falling pay cue, money in to a person is the bright coin (S5-06)
    case 'rent': if (!isHuman(e.from) && isHuman(e.to)) cue('coin', e.to, { pitch: sumPitch(e.amount) }); else cue('pay', e.from); if (isHuman(e.from)) haptic('rent'); toast(`${P(e.from).name} pays ${money(e.amount)} to ${e.to >= 0 ? P(e.to).name : 'the treasury'} for ${SPACES[e.space].name}${e.notes && e.notes.length ? ` (${e.notes.join(', ')})` : ''}`); await sleep(250); break;
    case 'buy': cue('buy', e.pid); toast(`${P(e.pid).name} buys ${SPACES[e.space].name}`); break;
    case 'won': cue('gavel', e.pid); toast(`${P(e.pid).name} wins ${SPACES[e.space].name} for ${money(e.amount)}`); await sleep(350); break;
    case 'unsold': sfx('unsold'); toast(`No bids for ${SPACES[e.space].name}`); break;
    case 'bid': cue('bid', e.pid, { pitch: sumPitch(e.amount) * 1.5 }); refreshDialog(); await sleep(150); break;
    case 'build': cue('build', e.pid); if (animOn()) {
      const now = performance.now(), spots = R.buildingSpots(e.space, e.level), sp = spots[spots.length - 1];
      R.view.drop[e.space] = { t0: now, dur: 520 };
      if (sp) R.view.puffs.push({ x: sp.x, y: sp.y, t0: now + 380, dur: 760, seed: Math.random() * 6 });
      await animate(560, () => {}); fxLoop();
    } break;
    case 'burn': sfx('bust'); break;
    case 'jury': cue('jail', e.pid); toast(`${P(e.pid).name} is held for the Grand Jury`); await sleep(300); break;
    case 'card': await showCard(e); break;
    case 'month': G.coach.month = true; sfx('month', { m: e.month }); toast(`${MONTHS[e.month]}, Year ${e.year + 1}`); break;
    case 'trade': cue('coin', e.from); toast('Trade accepted'); break;
    case 'declined': sfx('declined'); toast(`${P(e.to).name} declines the offer${e.why ? `: ${e.why}` : ''}`, e.why ? 3400 : 1600); break;
    case 'bankrupt': if (!(s.ended && isHuman(e.pid) && endingCue(s) === 'bust')) cue('bust', e.pid); /* the ending plays the loss sting once (C4-08) */ toast(`${P(e.pid).name} ${e.resigned ? 'resigns' : 'is bankrupt'}`, 2400); await sleep(500); break;
    case 'dividend': sfx('coin', { pitch: sumPitch(e.amount) }); toast(`Common dividend: ${money(e.amount)} each`); break;
    case 'turn': if (P(e.pid).kind === 'human') sfx('turn'); break;
    case 'again': cue('again', e.pid); break;
    case 'released': cue('release', e.pid); break;
    case 'mortgage': cue('mort', e.pid); break;
    case 'unmortgage': cue('unmort', e.pid); break;
    case 'sell': cue('sell', e.pid); break;
    case 'auction': sfx('auctionStart'); break;
    case 'passbid': cue('drop', e.pid); break;
    case 'offer': sfx('offer'); break;
    case 'debt': cue('debt', e.pid); break;
    case 'over': sfx(endingCue(s)); haptic('over'); await sleep(700); G.waitingOk = false; closeDialog(true); scene('over'); break;
  }
}

// A drawn card lifts off its deck on the board, flies to the middle of the screen and flips; then the dialog opens.
async function flyCard(news) {
  if (!animOn() || G.scene !== 'game') return;
  const d = R.deckXY(news ? 'news' : 'talk');
  let x, y, w;
  if (B.B3.on) { const r = B.B3.canvas.getBoundingClientRect(), p = B.screenOf(d.x, d.y); x = r.left + p.x; y = r.top + p.y; w = d.w * r.width / R.view.W * 0.9; }
  else { const r = R.view.cv.getBoundingClientRect(); x = r.left + d.x; y = r.top + d.y; w = d.w; }
  const h = w * 1.38, back = artSrc(news ? 'back-news' : 'back-talk');
  const el = document.createElement('div'); el.className = 'flycard ' + (news ? 'news' : 'talk'); el.setAttribute('aria-hidden', 'true');
  el.style.cssText = `left:${x - w / 2}px;top:${y - h / 2}px;width:${w}px;height:${h}px`;
  el.innerHTML = `<div class="fc back"${back ? ` style="background-image:url(${back})"` : ''}><span>${news ? 'HEADLINE' : 'TOWN TALK'}</span></div><div class="fc front"></div>`;
  document.body.append(el);
  const tx = window.innerWidth / 2 - x, ty = window.innerHeight / 2 - y, k = Math.min(3.2, (Math.min(window.innerWidth, window.innerHeight) * 0.42) / h);
  G.anim++;
  try {
    await el.animate([
      { transform: 'translate(0,0) rotateY(0deg) scale(1)', offset: 0 },
      { transform: `translate(${tx * 0.45}px,${ty * 0.45 - 30}px) rotateY(0deg) scale(${1 + (k - 1) * 0.5}) rotateZ(-4deg)`, offset: 0.45 },
      { transform: `translate(${tx}px,${ty}px) rotateY(180deg) scale(${k})`, offset: 1 },
    ], { duration: 560, easing: 'cubic-bezier(.25,.7,.25,1)', fill: 'forwards' }).finished;
  } catch (err) { /* animation cancelled */ }
  el.remove(); G.anim--;
}
async function showCard(e) {
  sfx('card');
  await flyCard(e.deck === 'news');
  const s = G.s, news = e.deck === 'news';
  const humanTable = s.players.some((p) => p.kind === 'human' && !p.out);
  const who = e.pid != null ? s.players[e.pid] : null;
  const next = s.players[E.actor(s)] || null;
  const needOk = humanTable && !G.fast && (news ? next && next.kind === 'human' : who && who.kind === 'human');
  openDialog(`${cardHtml(e.id, s, who && who.name)}<div class="btns"><button class="btn primary" data-ok>OK</button></div>`, { name: 'card', closable: true });
  if (needOk) {
    G.waitingOk = true;
    await new Promise((res) => { G.cardDone = res; });
    G.waitingOk = false;
  } else {
    // A rival's card is held for a moment, and the human can end the hold: OK, Space or Enter on the focused button, or a tap on the card.
    const hold = humanTable ? (G.settings.ai === 'normal' ? AI_CARD_HOLD.normal : AI_CARD_HOLD.other) : 600;
    if (!G.fast && !G.skip && !G.rush) await new Promise((res) => { const t = setTimeout(res, hold); G.cardDone = () => { clearTimeout(t); res(); }; });
    if (G.dialog === 'card') closeDialog(true);
  }
}

// AI pacing: when nothing is presenting, let an AI act after a short delay.
function schedule() {
  clearTimeout(G.aiTimer); G.aiTimer = 0;
  const s = G.s;
  if (!s || s.ended || G.scene !== 'game' || G.busy || G.hidden || G.stale) return;
  if (autoEndPending()) { G.aiTimer = setTimeout(() => { G.aiTimer = 0; if (!G.busy && !G.hidden && !G.stale && autoEndPending()) perform({ type: 'end' }); }, AUTO_END_MS); return; }
  if (G.aiPaused) return;
  const a = E.actor(s);
  if (a < 0 || s.players[a].kind !== 'ai') return;
  if (G.dialog && G.dialog !== 'auction' && G.dialog !== 'deed' && G.dialog !== 'ledger') return;
  G.aiTimer = setTimeout(() => { G.aiTimer = 0; if (G.busy || !G.s || G.s.ended || G.aiPaused || G.hidden) return; const act = aiAction(G.s); if (act) { const r = perform(act); if (!r.ok) { console.warn('AI action failed', act, r.error); perform({ type: legalFallback() }); } } }, aiDelay());
}
// Auto end turn (S1-05, an option, off by default): once a human has landed and there is nothing to build or lift, the turn ends
// by itself after a moment. Selling and mortgaging stay in Manage but do not hold the turn: they only raise cash, and
// the game offers them the moment a debt needs them. Doubles end the same way: the next roll is one tap sooner.
const AUTO_END_MS = 600, MOVED_SUB = 'Moved: manage, trade or end the turn', MOVED_ENDING = 'Moved: ending your turn…';
// The bar says whether the turn is about to end by itself; a dialog opening or closing changes the answer.
function autoEndNote() {
  if (!G.settings.autoEnd || G.scene !== 'game' || !G.s || G.s.phase !== 'post' || G.busy) return;
  const sub = document.querySelector('#turnbar .who .status'); if (sub) sub.textContent = autoEndPending() ? MOVED_ENDING : MOVED_SUB;
}
function autoEndPending() {
  const s = G.s;
  if (!G.settings.autoEnd || !s || s.ended || s.phase !== 'post' || G.dialog || G.waitingOk || !humanActor()) return false;
  return !E.legal(s).some((x) => x.type === 'build' || x.type === 'unmortgage');
}
function legalFallback() { const L = E.legal(G.s); return (L.find((a) => ['end', 'roll', 'pass', 'decline', 'bankrupt'].includes(a.type)) || L[0]).type; }

// ---------- game HUD ----------
// Net worth on a phone's baron card: whole dollars, or thousands once five digits would not fit.
const miniMoney = (v) => (Math.abs(v) >= 10000 ? `${v < 0 ? '-' : ''}$${Math.round(Math.abs(v) / 1000)}k` : money(v));
// What the next roll could cost (S3-14), under the turn bar's status line.
function riskText(s, pid) {
  const { chance, max } = E.rollRisk(s, pid);
  return max ? `Rent risk next roll: up to ${money(max)} (${Math.max(1, Math.round(chance * 100))}% of rolls)` : 'No rent to pay on your next roll';
}
function humanActor() { const s = G.s; if (!s || s.ended) return null; const a = E.actor(s); return a >= 0 && s.players[a].kind === 'human' ? s.players[a] : null; }
const can = (type) => G.s && E.legal(G.s).some((a) => a.type === type);

// A throw while drawing the HUD or a dialog must not leave a half-drawn screen with no way out.
function recover(err) {
  console.warn('Recovered from an error', err);
  if (G.dialog === 'error') return;
  if (G.dialog) closeDialog(true);
  sfx('error');
  openDialog(`<h2 id="dlg-title">Something went wrong</h2><p>The game hit an unexpected error. Your game is saved up to your last move.</p>
    <div class="btns"><button class="btn primary" data-title>Return to title</button><button class="btn" data-ok>Keep playing</button></div>`, { name: 'error' });
  $('#modal').querySelector('[data-title]').addEventListener('click', () => { closeDialog(true); G.back = null; scene('title'); });
}
function refresh() {
  try { refreshView(); } catch (err) { recover(err); }
}
function refreshView() {
  const s = G.s;
  if (!s || G.scene !== 'game') return;
  // clock
  const sea = E.seasonsNow(s);
  // the game length rides in the chip row, so the month title never wraps
  const total = s.opts.mode === 'short' ? 12 : s.opts.years ? s.opts.years * 12 : 0, at = Math.min(total, s.monthsPlayed + 1);
  const len = total ? `Month ${at} of ${total}` : '';
  $('#clock').innerHTML = `<div class="month">${MONTHS[s.month]} · Year ${s.year + 1}</div><div class="seasons">${len ? `<span class="chip len" style="--p:${Math.round((at - 1) / total * 100)}%">${len}</span>` : ''}${sea.map((x) => { const up = Object.values(x.d).some((m) => m > 1); return `<button type="button" class="chip ${up ? 'up' : 'down'}" data-season="${x.id}" aria-label="${esc(x.name)}: what it does">${up ? '▲' : '▼'} ${esc(x.name)}</button>`; }).join('') || '<span class="chip">Off season</span>'}</div>`;
  // turn bar
  const a = s.ended ? s.winner : E.actor(s), A = s.players[a];
  const sub = s.ended ? 'Game over' : s.phase === 'auction' ? `Auction: ${SPACES[s.pending.space].name}` : s.phase === 'trade' ? `Considering ${s.players[s.pending.from].name}'s offer` : s.phase === 'debt' ? `Owes ${money(s.debts[0].amount)}: must raise cash` : s.phase === 'buy' ? `Landed on ${SPACES[s.pending.space].name} (${money(SPACES[s.pending.space].price)})` : A.held && s.phase === 'roll' ? 'Held in the Grand Jury Room' : s.phase === 'roll' ? (s.players[s.turn].doubles ? 'Doubles! Roll again' : 'To roll') : (autoEndPending() ? MOVED_ENDING : MOVED_SUB);
  const tb = $('#turnbar'); tb.innerHTML = '';
  const tface = faceArt(A);
  if (tface) { const im = document.createElement('img'); im.className = 'face'; im.src = tface; im.alt = ''; tb.append(im); }
  tb.append(R.tokenCanvas(A.token, 36, a + 1));
  const w = document.createElement('div'); w.className = 'who';
  w.innerHTML = `${esc(A.name)}${A.kind === 'ai' ? ` <span class="sub" style="display:inline">(${esc(PERSONAS[A.persona].name)} AI)</span>` : ''}<span class="sub status">${esc(sub)}</span>${A.kind === 'human' && !s.ended && (s.phase === 'roll' || s.phase === 'post') && !A.held ? `<span class="risk" id="risk">${esc(riskText(s, a))}</span>` : ''}`;
  tb.append(w);
  const cash = document.createElement('div'); cash.innerHTML = `<strong>${money(A.cash)}</strong>`; tb.append(cash);
  renderActions();
  renderPlayers();
  coachRender();
  // dialogs driven by phase
  const h = humanActor();
  if (!G.busy && G.dialog !== 'error') {
    if (s.phase === 'auction' && G.dialog !== 'auction' && G.dialog !== 'card') openAuction();
    else if (s.phase !== 'auction' && G.dialog === 'auction') closeDialog(true);
    if (s.phase === 'trade' && h && G.dialog !== 'incoming' && G.dialog !== 'card') openIncoming();
    if (s.phase !== 'trade' && G.dialog === 'incoming') closeDialog(true);
    if (s.phase === 'debt' && h && G.dialog !== 'debt' && G.dialog !== 'card') openDebt();
    if (s.phase !== 'debt' && G.dialog === 'debt') closeDialog(true);
  }
  setCrowd(s.phase === 'auction' ? 1 : 0.2);
  refreshDialog();
  if (narrow()) layout(); else draw();
}

// Skip ahead (S1-03): while rivals play and a human is at the table, one tap or Space gets to the human's next move.
const rushable = () => !!G.s && !G.s.ended && G.scene === 'game' && !humanActor() && G.s.players.some((p) => p.kind === 'human' && !p.out);
function startRush() {
  if (!rushable() || G.rush) return;
  G.rush = true; G.skip = G.busy; renderActions(); announce('Skipping ahead.');
  if (!G.busy) schedule();
}
function btn(label, key, onClick, cls = '', disabled = false, aria) {
  const b = document.createElement('button'); b.className = 'btn ' + cls; b.type = 'button';
  b.innerHTML = `${label}${key ? ` <kbd aria-hidden="true">${key}</kbd>` : ''}`;
  if (aria || key) b.setAttribute('aria-label', aria || `${label.replace(/<[^>]+>/g, '')} (${key})`);
  if (key) b.dataset.key = key;
  b.disabled = disabled; b.addEventListener('click', () => { unlock(); onClick(); });
  return b;
}

function renderActions() {
  const s = G.s, el = $('#actions'); el.innerHTML = '';
  const h = humanActor();
  if (!h) {
    const note = document.createElement('span'); note.className = 'ai-note';
    note.textContent = s.ended ? 'Game over.' : `${s.players[E.actor(s)].name} is thinking…`;
    el.append(note);
    if (rushable()) el.append(btn('Skip ahead', '', startRush, 'ghost', G.rush, 'Skip ahead to your turn (Space)'));
    return;
  }
  const busy = G.busy;
  const p = s.phase, moving = busy && animOn() && !G.dialog;
  if (p === 'roll') {
    const P0 = s.players[s.turn];
    if (P0.held) {
      el.append(btn('Roll for doubles', 'R', () => perform({ type: 'roll' }), 'primary', busy));
      const bailNeed = RULES.bail - P0.cash;
      el.append(btn(`Pay ${money(RULES.bail)}${bailNeed > 0 ? ` <small class="need">need ${money(bailNeed)} more</small>` : ''}`, 'B', () => perform({ type: 'bail' }), '', busy || !can('bail'), `Pay ${money(RULES.bail)} to leave${bailNeed > 0 ? `, you need ${money(bailNeed)} more` : ''} (B)`));
      if (P0.pardons) el.append(btn('Use Pardon', '', () => perform({ type: 'pardon' }), '', busy));
    } else el.append(btn('Roll', 'R', () => perform({ type: 'roll' }), 'primary', busy));
    el.append(btn('Manage', 'M', () => openManage(), '', busy), btn('Trade', 'T', () => openTrade(), '', busy));
  } else if (p === 'buy') {
    const i = s.pending.space;
    const need = SPACES[i].price - h.cash;
    el.append(btn(`Buy ${money(SPACES[i].price)}${need > 0 ? ` <small class="need">need ${money(need)} more</small>` : ''}`, 'B', () => perform({ type: 'buy' }), 'primary', busy || need > 0, `Buy for ${money(SPACES[i].price)}${need > 0 ? `, you need ${money(need)} more` : ''} (B)`));
    el.append(btn('Auction', 'A', () => perform({ type: 'decline' }), '', busy));
    el.append(btn('Deed', '', () => openDeed(i), 'ghost', false, `Read the deed for ${SPACES[i].name}`));
  } else if (p === 'post') {
    el.append(btn(s.again ? 'Roll again' : 'End turn', 'E', () => perform({ type: 'end' }), 'primary', busy));
    el.append(btn('Manage', 'M', () => openManage(), '', busy), btn('Trade', 'T', () => openTrade(), '', busy));
  } else if (p === 'auction') el.append(btn('Open auction', '', () => openAuction(), 'primary', moving));
  else if (p === 'debt') el.append(btn('Raise cash', '', () => openDebt(), 'primary', moving));
  else if (p === 'trade') el.append(btn('Review offer', '', () => openIncoming(), 'primary', moving));
  // While the pieces move the buttons stay where they are, switched off, with the way to skip written under them (S1-08).
  if (moving) { const n = document.createElement('span'); n.className = 'ai-note moving'; n.textContent = 'Moving… tap the board or press Space to skip'; el.append(n); }
}

const shownCash = {};
// Counts a cash figure from its last shown value to the new one, flashing green or red.
function countCash(el, id, to) {
  const from = shownCash[id] ?? to; shownCash[id] = to;
  if (from === to || !animOn()) { el.textContent = money(to); return; }
  el.classList.add(to > from ? 'gain' : 'loss');
  const t0 = performance.now(), dur = 650;
  const tick = (now) => { const q = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - q, 3); el.textContent = money(Math.round(from + (to - from) * e)); if (q < 1) requestAnimationFrame(tick); else setTimeout(() => el.classList.remove('gain', 'loss'), 350); };
  requestAnimationFrame(tick);
}
function renderPlayers() {
  const s = G.s, ol = $('#players'); ol.innerHTML = '';
  ol.dataset.n = s.players.length;
  // phones show first names; where two barons share one ("Player 1", "Player 2") they keep their full names
  const first = (p) => p.name.split(' ')[0], firsts = s.players.map(first);
  const short = (p) => { const w = p.name.split(' '); return w.length > 2 ? w[0] + ' ' + w[w.length - 1] : p.name; }; // "Jack Tolliver II" -> "Jack II"
  for (const p of s.players) {
    const li = document.createElement('li');
    li.addEventListener('mouseenter', () => { R.view.hiOwner = p.id; draw(); });
    li.addEventListener('mouseleave', () => { R.view.hiOwner = undefined; draw(); });
    li.className = (p.id === s.turn ? 'now ' : '') + (p.out ? 'out' : '');
    li.style.setProperty('--seat', TOKENS[p.token].color);
    li.append(R.tokenCanvas(p.token, 34, p.id + 1));
    const d = document.createElement('div'); d.className = 'pinfo';
    const n = E.owned(s, p.id).length;
    const face = faceArt(p);
    if (face) { const im = document.createElement('img'); im.className = 'face'; im.src = face; im.alt = ''; li.append(im); }
    const fan = E.owned(s, p.id).map((i) => SPACES[i].d ? DISTRICTS[SPACES[i].d].color : '#355E41').map((c) => `<i style="background:${c}"></i>`).join('');
    d.innerHTML = `<span class="nm"><span class="full">${esc(p.name)}</span><span class="first">${esc(firsts.filter((f) => f === first(p)).length > 1 ? short(p) : first(p))}</span></span><span class="cash"></span>${p.out ? '' : `<span class="mini">${n} lot${n === 1 ? '' : 's'} · ${miniMoney(E.netWorth(s, p.id))}</span>${p.held || p.pardons ? `<span class="mini tag">${[p.held ? 'Held' : '', p.pardons ? 'Pardon' : ''].filter(Boolean).join(' · ')}</span>` : ''}`}${fan ? `<span class="fan" aria-hidden="true">${fan}</span>` : ''}<span class="meta">${p.kind === 'ai' ? esc(PERSONAS[p.persona].name) + ' AI · ' + esc(levelName(p)) : 'Human'} · ${n} lot${n === 1 ? '' : 's'} · worth ${money(E.netWorth(s, p.id))}${p.held ? ' · held' : ''}${p.pardons ? ' · pardon' : ''}</span>`;
    li.append(d);
    const cashEl = d.querySelector('.cash'); if (p.out) cashEl.textContent = resigned(s, p.id) ? 'Resigned' : 'Bankrupt'; else countCash(cashEl, p.id, p.cash);
    li.setAttribute('aria-label', `${p.name}${p.kind === 'ai' ? ` (${levelName(p)} AI)` : ''}${p.id === s.turn ? ', current turn' : ''}: ${p.out ? (resigned(s, p.id) ? 'resigned' : 'bankrupt') : money(p.cash) + ' cash, ' + n + ' lots, net worth ' + money(E.netWorth(s, p.id)) + (p.held ? ', held in the Grand Jury Room' : '') + (p.pardons ? ', holds a pardon' : '')}`);
    ol.append(li);
  }
}

// ---------- dialogs ----------
function openDialog(html, opts = {}) {
  const m = $('#modal');
  G.dialog = opts.name || 'dialog'; G.dialogRender = opts.render || null; G.dialogClosable = opts.closable !== false; G.onClose = opts.onClose || null;
  m.innerHTML = `<div class="dlg${animOn() ? ' anim' : ''}" role="dialog" aria-modal="true" aria-labelledby="dlg-title">${html}</div>`;
  m.hidden = false; autoEndNote(); hidePeek();
  if (animOn()) { G.dlgAnim = true; const d = m.querySelector('.dlg'); d.addEventListener('animationend', () => { G.dlgAnim = false; }, { once: true }); setTimeout(() => { G.dlgAnim = false; }, 400); }
  wireDialog();
  if (G.dialog === 'pause') holdAudio('pause', true);
  else if (['manage', 'trade', 'ledger'].includes(G.dialog)) sfx('open');
  const f = m.querySelector('[data-ok], .btn.primary, button, input, select');
  if (f) f.focus({ preventScroll: true });
}
function wireDialog() {
  const m = $('#modal');
  m.querySelectorAll('[data-ok]').forEach((b) => b.addEventListener('click', () => closeDialog()));
  m.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => closeDialog()));
}
function closeDialog(force) {
  if (!G.dialog) return;
  if (!force && !G.dialogClosable) return;
  const was = G.dialog;
  if (was === 'mixer') $('#modal').oninput = null;
  if (was === 'pause') holdAudio('pause', false);
  G.dialog = null; G.dialogRender = null; G.dialogClosedAt = performance.now();
  const m = $('#modal'); m.hidden = true; m.innerHTML = ''; autoEndNote();
  if (was === 'card' && G.cardDone) { const d = G.cardDone; G.cardDone = null; d(); }
  if (G.onClose) { const f = G.onClose; G.onClose = null; f(); }
  if (G.scene === 'game') { const k = document.querySelector('#actions .btn.primary'); if (k) k.focus({ preventScroll: true }); }
  schedule();
}
function refreshDialog() {
  if (!G.dialogRender) return;
  const m = $('#modal'), active = document.activeElement, key = active && active.dataset ? active.dataset.f : null;
  const box = m.querySelector('.dlg'), top = box ? box.scrollTop : 0;
  m.querySelector('.dlg').innerHTML = G.dialogRender();
  wireDialog();
  if (box) box.scrollTop = top;
  const back = key && m.querySelector(`[data-f="${key}"]`);
  if (back && !back.disabled) back.focus({ preventScroll: true }); else { const f = m.querySelector('.btn.primary:not(:disabled), button:not(:disabled)'); if (f && !m.contains(document.activeElement)) f.focus({ preventScroll: true }); }
}

function openDeed(i) {
  sfx('deed');
  openDialog(`${deedHtml(G.s, i)}<div class="btns"><button class="btn primary" data-ok>Close</button></div>`, { name: 'deed' });
  R.view.cursor = i; draw();
}

// The Town ledger as a sheet, for phones where the panel has no room for it.
const ledgerRender = () => `<h2 id="dlg-title">Town ledger</h2><ol class="ledger">${G.s.log.slice(-60).map((t) => `<li>${esc(t)}</li>`).join('')}</ol><div class="btns"><button class="btn primary" data-ok>Close</button></div>`;
function openLedger() {
  if (!G.s) return;
  openDialog(ledgerRender(), { name: 'ledger', render: ledgerRender });
  const box = $('#modal .dlg'); if (box) box.scrollTop = box.scrollHeight;
}

// A quick volume sheet from the top bar, so a level can be fixed without leaving the table (S5-07).
function openMixer() {
  const render = () => `<h2 id="dlg-title">Volume</h2>${G.settings.sound ? '' : '<p class="fine">Sound is off. Turn it on with the speaker button.</p>'}
    <div class="mixer">${Object.keys(VOLS).map((k) => `<div class="mixrow"><span>${VOLS[k]}</span>${volSlider(k, true)}</div>`).join('')}</div>
    <div class="btns"><button class="btn primary" data-ok>Done</button></div>`;
  openDialog(render(), { name: 'mixer' });
  $('#modal').oninput = onVolume;
}
function openPause() {
  if (!G.s) return;
  // Resign (S6-19): a human baron leaves the table on their own turn. Two taps, as for bankruptcy.
  const me = humanActor(), canResign = !!me && can('resign'), anyHuman = G.s.players.some((p) => p.kind === 'human' && !p.out);
  openDialog(`<h2 id="dlg-title">Menu</h2><p class="fine goal">${esc(GOAL_TEXT)}</p>${saveNote() ? `<p class="nosave" role="status">${saveNote()}</p>` : ''}<div class="menu">
    <button class="btn primary" data-ok>Resume</button>
    <button class="btn" data-go="help">How to play</button>
    <button class="btn" data-mixer>Volume</button>
    <button class="btn" data-go="settings">Settings</button>
    ${anyHuman ? `<button class="btn danger" data-resign ${canResign ? '' : 'disabled aria-describedby="resign-why"'}>Resign</button>` : ''}
    <button class="btn" data-go="title">Save and quit to title</button></div>${anyHuman && !canResign ? '<p class="fine" id="resign-why">You can resign on your own turn.</p>' : ''}`, { name: 'pause' });
  const rb = $('#modal').querySelector('[data-resign]');
  if (rb && canResign) rb.addEventListener('click', () => {
    if (!rb.dataset.sure) { rb.dataset.sure = '1'; rb.textContent = `Tap again: ${me.name} leaves the table`; rb.classList.add('primary'); return; }
    closeDialog(true); perform({ type: 'resign' });
  });
  $('#modal').querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => { const to = b.dataset.go; closeDialog(true); G.back = 'game'; scene(to); }));
  $('#modal').querySelector('[data-mixer]').addEventListener('click', () => { closeDialog(true); openMixer(); }); // the card has let go of the music, so the sliders can be heard
}

// Manage: build, sell, mortgage, lift for the human who may act.
function manageRender(debt) {
  const s = G.s;
  if (!s || s.ended || (debt && s.phase !== 'debt')) return '<p>Settled.</p>';
  const a = E.actor(s), p = s.players[a], L = E.legal(s);
  const has = (t, i) => L.some((x) => x.type === t && x.space === i);
  const mine = E.owned(s, a);
  const groups = [...DISTRICT_ORDER.map((d) => [DISTRICTS[d].name, LOTS_BY_D[d]]), ['Lines and utility', OWNABLE.filter((i) => SPACES[i].type !== 'lot')]]
    .map(([n, ids]) => [n, ids.filter((i) => mine.includes(i))]).filter(([, ids]) => ids.length);
  const rows = groups.map(([n, ids]) => `<h3>${esc(n)}</h3><ul class="mlist">${ids.map((i) => {
    const lot = s.lots[i], sp = SPACES[i];
    const st = lot.mortgaged ? 'mortgaged' : lot.level === 4 ? 'Grand Resort' : lot.level ? `${lot.level} bathhouse${lot.level > 1 ? 's' : ''}` : 'no buildings';
    // Why a button is greyed out, in words under the row (S2-04); the buttons point at the line for screen readers.
    const bw = !debt && sp.type === 'lot' ? E.whyNot(s, a, 'build', i) : '', mw = E.whyNot(s, a, 'mortgage', i) || (debt && lot.mortgaged ? 'Not while you owe a debt' : E.whyNot(s, a, 'unmortgage', i));
    const dby = (w) => (w ? ` aria-describedby="why${i}"` : '');
    const why = [bw && `Build: ${bw}`, mw && `${lot.mortgaged ? 'Lift' : 'Mortgage'}: ${mw}`].filter(Boolean).join(' · ');
    return `<li><span class="lname">${lotLabel(i)} <span class="fine">· ${st} · rent ${money(E.rentOf(s, i, 7))}</span></span>
      ${sp.type === 'lot' && !debt ? `<button class="btn" data-f="b${i}" data-act="build" data-i="${i}" ${has('build', i) ? '' : 'disabled'}${dby(bw)}>Build ${money(E.buildCost(i))}</button>` : ''}
      ${sp.type === 'lot' ? `<button class="btn" data-f="s${i}" data-act="sell" data-i="${i}" ${has('sell', i) ? '' : 'disabled'}>Sell +${money(Math.floor(E.buildCost(i) * RULES.sellRate))}</button>` : ''}
      ${lot.mortgaged ? `<button class="btn" data-f="u${i}" data-act="unmortgage" data-i="${i}" ${has('unmortgage', i) ? '' : 'disabled'}${dby(mw)}>Lift −${money(E.unmortgageCost(i))}</button>`
        : `<button class="btn" data-f="m${i}" data-act="mortgage" data-i="${i}" ${has('mortgage', i) ? '' : 'disabled'}${dby(mw)}>Mortgage +${money(sp.price / 2)}</button>`}${why ? `<span class="why" id="why${i}">${esc(why)}</span>` : ''}</li>`;
  }).join('')}</ul>`).join('');
  const head = debt ? `<h2 id="dlg-title">Raise cash</h2><p><strong>${esc(p.name)}</strong> owes <strong>${money(s.debts[0].amount)}</strong>${s.debts[0].to >= 0 ? ` to ${esc(s.players[s.debts[0].to].name)}` : ''} and has <strong>${money(p.cash)}</strong>. Sell bathhouses or mortgage lots; the debt is paid as soon as you have enough.</p>`
    : `<h2 id="dlg-title">Manage lots · ${money(p.cash)}</h2><p class="fine">Build on districts you own outright (one level per lot per turn). Selling returns half the cost.</p>`;
  return `${head}${rows || '<p>No lots yet.</p>'}<div class="btns">${!debt && G.undo.length ? `<button class="btn" data-f="undo" data-undo aria-label="Undo the last ${esc(G.undo[G.undo.length - 1].what)}, on ${esc(G.undo[G.undo.length - 1].where)}" ${G.busy ? 'disabled' : ''}>Undo ${G.undo[G.undo.length - 1].what === 'lift' ? 'the lift' : esc(G.undo[G.undo.length - 1].what)}</button>` : ''}${debt ? `<button class="btn" data-f="bk" data-act="bankrupt">Declare bankruptcy</button>` : `<button class="btn primary" data-ok>Done</button>`}</div>`;
}
function wireManage() {
  $('#modal').addEventListener('click', onManageClick);
}
function onManageClick(ev) {
  const u = ev.target.closest('[data-undo]'); if (u && G.dialog === 'manage') { undoLast(); return; }
  const b = ev.target.closest('[data-act]'); if (!b || !G.dialog || (G.dialog !== 'manage' && G.dialog !== 'debt')) return;
  const t = b.dataset.act;
  if (t === 'bankrupt') { if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Confirm bankruptcy'; b.classList.add('primary'); return; } perform({ type: 'bankrupt' }); return; }
  perform({ type: t, space: +b.dataset.i });
}
function openManage() { if (!humanActor() || !(can('build') || can('sell') || can('mortgage') || can('unmortgage') || can('end') || can('roll'))) return; coachDone('build'); openDialog(manageRender(false), { name: 'manage', render: () => manageRender(false) }); }
function openDebt() { openDialog(manageRender(true), { name: 'debt', closable: false, render: () => manageRender(true) }); }

// Auction
// A baron's portrait picture: an AI's cameo, or the one a human chose in setup (S4-09). A human who chose none has none, as before.
const faceArt = (p) => p.kind === 'ai' ? artSrc('face-' + p.persona) : PERSONA_KEYS.includes(p.face) ? artSrc('face-' + p.face) : '';
// A baron's small portrait in dialogs: the persona's cameo for an AI, the token for a human.
const tokUrl = {};
function baronImg(p) {
  const f = faceArt(p);
  if (f) return `<img class="bimg" src="${f}" alt="">`;
  const key = p.token + ':' + (art.ready ? 1 : 0);
  if (!tokUrl[key]) tokUrl[key] = R.tokenCanvas(p.token, 40).toDataURL();
  return `<img class="bimg tok" src="${tokUrl[key]}" alt="">`;
}
// A lot as a small deed tile: district band, its picture, name and price.
function lotTile(i, note = '') {
  const sp = SPACES[i], c = sp.type === 'lot' ? DISTRICTS[sp.d].color : '#355E41', pic = artSrc(spaceArt(i));
  return `<span class="lottile" style="--d:${c}">${pic ? `<img src="${pic}" alt="">` : '<i></i>'}<span class="ln">${esc(sp.name)}${note ? ` <span class="fine">${note}</span>` : ''}</span><span class="lp">${money(sp.price)}</span></span>`;
}
// Any amount (S1-04): a number field with quick raises and a Bid button, beside the three presets. The typed amount is
// kept while the dialog redraws, and starts again at the lowest bid when the bidding moves on.
const BID_QUICK = [10, 25, 50];
const bidHint = (min, cash, v) => (cash < min ? `You can't cover the next bid (${money(min)}); drop out.` : !Number.isInteger(v) ? 'Type a whole number of dollars.' : v < min ? `The lowest bid is ${money(min)}.` : v > cash ? `You have ${money(cash)}.` : `Bid between ${money(min)} and ${money(cash)}.`);
function bidRow(min, cash) {
  const key = G.s.pending.space + ':' + min, d = G.bidDraft && G.bidDraft.key === key ? G.bidDraft.v : min, off = cash < min ? 'disabled' : '';
  return `<div class="bidrow"><label>Your bid $<input type="number" inputmode="numeric" min="${min}" max="${cash}" step="10" value="${esc(d)}" data-f="bidamt" data-bidamt ${off} aria-describedby="bidhint"></label>
    <button class="btn primary" data-f="bidgo" data-bidgo ${off}>Bid</button></div>
    <div class="bidquick" role="group" aria-label="Raise the bid">${BID_QUICK.map((n) => `<button class="btn" data-f="bq${n}" data-bidadd="${n}" ${off}>+${n}</button>`).join('')}<button class="btn" data-f="bqmax" data-bidmax ${off}>Max</button></div>
    <p id="bidhint" class="fine" role="status">${bidHint(min, cash, Number(d))}</p>`;
}
function auctionRender() {
  const s = G.s;
  if (!s.pending || s.pending.kind !== 'auction') return '<p>The auction is over.</p>';
  const A = s.pending, sp = SPACES[A.space], a = E.actor(s), bidder = s.players[a], human = bidder.kind === 'human';
  const min = A.bid > 0 ? A.bid + RULES.minBid : A.min;
  const rows = A.order.map((q) => {
    const P = s.players[q], st = A.out.includes(q) ? 'out' : q === A.leader ? 'lead' : q === a ? 'now' : 'in';
    return `<li class="bidder ${st}" style="--seat:${TOKENS[P.token].color}">${baronImg(P)}<span class="bn">${esc(P.name)} <span class="fine">${money(P.cash)}</span></span><span class="paddle">${({ out: 'Out', lead: 'High bid', now: 'Bidding…', in: 'In' })[st]}</span></li>`;
  }).join('');
  const steps = [0, 40, 90].map((d) => min + d);
  const art = artSrc(spaceArt(A.space));
  return `<div class="aucthead">${art ? `<img src="${art}" alt="">` : ''}<div><div class="kicker">${isRow(A.space) ? 'Federal lease · auction only (game rule)' : 'Open auction · highest bid wins'}</div><h2 id="dlg-title">${isRow(A.space) ? 'Lease auction' : 'Auction'}: ${esc(sp.name)}</h2></div></div>
    <p class="fine">Game price ${money(sp.price)}${isRow(A.space) ? ` · federal lease, opening at ${money(A.min)}` : ''}</p>
    <div class="bidplaque"><span class="k">High bid</span><span class="bidbig">${A.bid ? money(A.bid) : '—'}</span><span class="by">${A.leader >= 0 ? `by <strong>${esc(s.players[A.leader].name)}</strong>` : 'No bids yet'}</span></div>
    <ul class="mlist bidders">${rows}</ul>
    ${human ? `<p><strong>${esc(bidder.name)}</strong>, your bid (cash ${money(bidder.cash)}):</p><div class="btns" style="justify-content:flex-start">
      ${steps.map((v, k) => `<button class="btn ${k === 0 ? 'primary' : ''}" data-f="bid${k}" data-bid="${v}" ${v > bidder.cash ? 'disabled' : ''}>Bid ${money(v)}</button>`).join('')}
      <button class="btn" data-f="pass" data-pass>Drop out</button></div>${bidRow(min, bidder.cash)}`
    : `<p class="ai-note">${esc(bidder.name)} is deciding…</p>`}
    <div class="btns plain"><button class="btn ghost" data-f="deed" data-deed="${A.space}">Deed</button></div>`;
}
function openAuction() { if (G.s.phase !== 'auction') return; openDialog(auctionRender(), { name: 'auction', closable: false, render: auctionRender }); }

// Trade: compose (human proposer)
function openTrade(to) {
  const s = G.s, me = humanActor();
  if (me && (s.phase === 'roll' || s.phase === 'post') && E.offersLeft(s) < 1) { toast(`You have made ${RULES.offersPerTurn} offers this turn. Try again next turn.`, 2600); sfx('error'); return; }
  if (!me || !can('propose')) return;
  const others = s.players.filter((p) => p.id !== me.id && !p.out);
  if (!others.length) return;
  const st = { to: to ?? others[0].id, give: new Set(), get: new Set(), giveCash: 0, getCash: 0, err: '' };
  G.trade = st;
  const render = () => {
    const P = s.players[st.to];
    const list = (pid, set, side) => E.owned(s, pid).filter((i) => E.tradeable(s, i)).map((i) => `<label class="chk lotpick"><input type="checkbox" data-side="${side}" data-i="${i}" data-f="${side}${i}" ${set.has(i) ? 'checked' : ''}> ${lotTile(i, s.lots[i].mortgaged ? '(mortgaged)' : '')}</label>`).join('') || '<p class="fine">Nothing tradeable.</p>';
    return `<h2 id="dlg-title">Propose a trade</h2>
      <div class="row"><label>Trade with <select data-f="to" data-to>${others.map((p) => `<option value="${p.id}" ${p.id === st.to ? 'selected' : ''}>${esc(p.name)}${p.kind === 'ai' ? ' (AI)' : ''}</option>`).join('')}</select></label></div>
      <div class="tradecols"><div class="tside"><h3>${baronImg(me)} You give</h3>${list(me.id, st.give, 'give')}<label class="chk">Cash $<input type="number" min="0" step="10" max="${me.cash}" value="${st.giveCash}" data-f="gc" data-cash="give" style="width:110px"></label></div>
      <div class="tside"><h3>${baronImg(P)} You get from ${esc(P.name)}</h3>${list(st.to, st.get, 'get')}<label class="chk">Cash $<input type="number" min="0" step="10" max="${P.cash}" value="${st.getCash}" data-f="tc" data-cash="get" style="width:110px"></label></div></div>
      ${st.err ? `<p role="alert" style="color:var(--danger);font-weight:700">${esc(st.err)}</p>` : ''}
      <p class="fine">Lots in districts with buildings can't be traded. Mortgaged lots keep their mortgage. Offers left this turn: ${E.offersLeft(s)} of ${RULES.offersPerTurn}.</p>
      <div class="btns"><button class="btn" data-f="cancel" data-ok>Cancel</button><button class="btn primary" data-f="propose" data-propose>Propose</button></div>`;
  };
  openDialog(render(), { name: 'trade', render });
  const m = $('#modal');
  const onChange = (ev) => {
    const t = ev.target;
    if (t.dataset.to != null) { st.to = +t.value; st.get.clear(); st.getCash = 0; refreshDialog(); }
    else if (t.dataset.side) { const set = t.dataset.side === 'give' ? st.give : st.get; t.checked ? set.add(+t.dataset.i) : set.delete(+t.dataset.i); }
    else if (t.dataset.cash) { const v = Math.max(0, Math.floor(+t.value || 0)); if (t.dataset.cash === 'give') st.giveCash = v; else st.getCash = v; }
  };
  m.onchange = onChange; m.oninput = (ev) => { if (ev.target.dataset.cash) onChange(ev); };
}
function submitTrade() {
  const st = G.trade, me = humanActor(); if (!st || !me) return;
  const act = { type: 'propose', to: st.to, give: { lots: [...st.give], cash: st.giveCash }, get: { lots: [...st.get], cash: st.getCash } };
  const err = E.validateOffer(G.s, me.id, act);
  if (err) { st.err = err.charAt(0).toUpperCase() + err.slice(1) + '.'; sfx('error'); refreshDialog(); return; }
  closeDialog(true); $('#modal').onchange = null; $('#modal').oninput = null;
  perform(act);
}

// Trade: incoming (human recipient)
function incomingRender() {
  const s = G.s; if (!s.pending || s.pending.kind !== 'trade') return '<p>No offer.</p>';
  const o = s.pending, F = s.players[o.from], T = s.players[o.to];
  const side = (x) => [...x.lots.map((i) => `<li>${lotTile(i)}</li>`), x.cash ? `<li class="cashline">${money(x.cash)} cash</li>` : ''].join('') || '<li class="fine">Nothing</li>';
  const hot = F.kind === 'human';
  return `<h2 id="dlg-title">Offer for ${esc(T.name)}</h2>${hot ? `<p><strong>Pass the device to ${esc(T.name)}.</strong></p>` : ''}
    <p class="offerby">${baronImg(F)}<span><strong>${esc(F.name)}</strong> offers:</span></p><div class="tradecols"><div class="tside"><h3>You receive</h3><ul class="lots">${side(o.give)}</ul></div><div class="tside"><h3>You give</h3><ul class="lots">${side(o.get)}</ul></div></div>
    <div class="btns"><button class="btn" data-f="dec" data-resp="0">Decline</button><button class="btn primary" data-f="acc" data-resp="1">Accept</button></div>`;
}
function openIncoming() { openDialog(incomingRender(), { name: 'incoming', closable: false, render: incomingRender }); }

// The bid field: quick raises and Max fill it, Bid (or Enter) places the bid if it is allowed.
const nextBid = () => (G.s.pending.bid > 0 ? G.s.pending.bid + RULES.minBid : G.s.pending.min);
const bidDraft = (min, v) => { G.bidDraft = { key: G.s.pending.space + ':' + min, v: String(v) }; };
function bidField(t) {
  const s = G.s, inp = $('#modal').querySelector('[data-bidamt]'), me = humanActor(); if (!inp || !me || !s.pending || s.pending.kind !== 'auction') return;
  const min = nextBid(), cash = me.cash, typed = inp.value.trim() === '' ? NaN : Number(inp.value);
  if (t && t.dataset.bidgo == null) {
    const v = t.dataset.bidmax != null ? cash : Math.min(cash, Math.max(min, (Number.isFinite(typed) ? Math.floor(typed) : min) + +t.dataset.bidadd));
    inp.value = v; bidDraft(min, v); $('#bidhint').textContent = bidHint(min, cash, v); inp.focus({ preventScroll: true }); return;
  }
  if (!Number.isInteger(typed) || typed < min || typed > cash) { $('#bidhint').textContent = bidHint(min, cash, typed); sfx('error'); inp.focus({ preventScroll: true }); return; }
  perform({ type: 'bid', amount: typed });
}
function onBidInput(ev) {
  const t = ev.target, me = humanActor(); if (!t.dataset || t.dataset.bidamt == null || !G.s.pending || !me) return;
  bidDraft(nextBid(), t.value); $('#bidhint').textContent = bidHint(nextBid(), me.cash, t.value.trim() === '' ? NaN : Number(t.value));
}
function onBidKey(ev) { if (ev.key === 'Enter' && ev.target.dataset && ev.target.dataset.bidamt != null) { ev.preventDefault(); bidField(null); } }

// Global delegated clicks inside the modal.
function onModalClick(ev) {
  if (G.dialog === 'card' && G.cardDone && !G.waitingOk) { closeDialog(true); return; }
  const t = ev.target.closest('button'); if (!t) return;
  unlock();
  if (t.dataset.bid) perform({ type: 'bid', amount: +t.dataset.bid });
  else if (t.dataset.bidadd || t.dataset.bidmax != null || t.dataset.bidgo != null) bidField(t);
  else if (t.dataset.pass != null) perform({ type: 'pass' });
  else if (t.dataset.resp != null) perform({ type: 'respond', accept: t.dataset.resp === '1' });
  else if (t.dataset.propose != null) submitTrade();
  else if (t.dataset.deed) { const i = +t.dataset.deed; const back = G.dialog; closeDialog(true); openDialog(`${deedHtml(G.s, i)}<div class="btns"><button class="btn primary" data-ok>Back</button></div>`, { name: 'deed', onClose: () => { if (back === 'auction') openAuction(); } }); }
}

// ---------- scenes ----------
// Music and ambience follow the screen: the Gazette has its own piece and place; screens opened from a game keep the game's.
function moodFor(name) {
  if (name === 'over') return ['results', 'bathhouse'];
  if (name === 'game' || (name !== 'title' && G.back === 'game' && G.s)) return ['play', 'town'];
  return ['title', 'town'];
}
function scene(name) {
  G.scene = name;
  if (!backGuardLive()) disarmBackGuard(); // the title, the results and the menus from the title have nothing to guard
  setMood(...moodFor(name));
  if (name !== 'game') setCrowd(0.2);
  const scr = $('#screen'), app = $('#app');
  if (name !== 'game') { clearTimeout(G.aiTimer); G.aiTimer = 0; const tt = $('#toast'); tt.style.transition = 'none'; tt.classList.remove('show'); void tt.offsetWidth; tt.style.transition = ''; }
  if (name === 'game') {
    if (!G.s) return scene('title');
    const ev = $('#event'); ev.textContent = ''; ev.classList.remove('on');
    scr.innerHTML = ''; app.hidden = false;
    coachRender(); layout(); refresh(); flushLog(); schedule();
    const f = document.querySelector('#actions .btn.primary'); if (f) f.focus({ preventScroll: true });
    return;
  }
  app.hidden = true; closeDialog(true);
  scr.scrollTop = 0;
  if (name === 'title') screenTitle(scr);
  else if (name === 'setup') screenSetup(scr);
  else if (name === 'help') screenHelp(scr);
  else if (name === 'settings') screenSettings(scr);
  else if (name === 'about') screenAbout(scr);
  else if (name === 'career') screenCareer(scr);
  else if (name === 'over') screenOver(scr);
  const h = scr.querySelector('h1, h2'); if (h) { h.tabIndex = -1; }
  const f = scr.querySelector('.btn.primary, .btn'); if (f) f.focus({ preventScroll: true });
}

// An AI seat's level name; a save from before levels reads as Normal.
const levelName = (p) => (LEVELS[p.level] || LEVELS.normal).name;

// Is the stored game from a newer version of the game? (the same test as the career record's)
function loadSaveLock() {
  let raw = null;
  try { raw = JSON.parse(store.get(SAVE) || 'null'); } catch (e) { raw = null; }
  G.saveLocked = !!(raw && typeof raw === 'object' && Number.isFinite(raw.v) && raw.v > E.VERSION);
}
function hasSave() { try { const s = JSON.parse(store.get(SAVE) || 'null'); return E.validateSave(s) && !s.ended ? s : null; } catch (e) { return null; } }

function screenTitle(scr) {
  const save = hasSave();
  const lid = artSrc('title-lid'), lidTall = artSrc('title-lid-tall') || lid;
  scr.innerHTML = `<div class="wrap title-hero">${lid ? `<div class="lid"><picture><source media="(max-aspect-ratio: 1/1)" srcset="${lidTall}"><img id="lidimg" src="${lid}" alt=""></picture>
      <div class="lidtitle" aria-hidden="true"><span class="pre">The Hot Springs game of</span><span class="big">Bathhouse Barons</span><span class="sub">Lease · Build · Prosper</span></div></div>` : '<canvas id="titleart" width="1120" height="420" aria-hidden="true"></canvas>'}
    <h1 class="${lid ? 'sr-only' : ''}">Bathhouse Barons</h1><p class="lede">Lease the bathhouses, build grand resorts and ride the seasons of Hot Springs, Arkansas.</p>
    ${saveNote() ? `<p class="nosave" role="status">${saveNote()}</p>` : ''}
    <div class="menu"><button class="btn primary" data-go="setup">New game</button>
    <button class="btn" data-go="continue" ${save ? '' : 'disabled'}>Continue${save ? ` (${MONTHS[save.month]}, Year ${save.year + 1})` : ''}</button>
    <button class="btn" data-go="help">How to play</button><button class="btn" data-go="career">Career</button><button class="btn" data-go="settings">Settings</button><button class="btn" data-go="about">About</button></div>
    <p class="fine" style="margin-top:18px">An original game for 2–6 barons, human or AI. Real places appear as setting and history only.</p></div>`;
  if ($('#titleart')) drawTitleArt($('#titleart'));
  const li = $('#lidimg'); if (li && !li.complete) { G.imgWait = (G.imgWait || 0) + 1; const done = () => { G.imgWait--; }; li.decode().then(done, done); }
  scr.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => {
    unlock();
    const g = b.dataset.go; G.back = 'title';
    if (g === 'continue') {
      const sv = hasSave();
      if (sv) {
        try { G.tipsOn = !G.settings.tipsSeen; loadGame(sv); scene('game'); }
        catch (err) { console.warn('Saved game could not be opened', err); store.remove(SAVE); G.s = null; scene('title'); toast('That saved game could not be opened and was discarded.', 3200); }
      }
    }
    else scene(g);
  }));
}

function drawTitleArt(c) {
  const x = c.getContext('2d'), W = c.width, H = c.height, dark = R.view.theme === 'dark';
  const sky = x.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, dark ? '#1F1C2E' : '#F6E9C8'); sky.addColorStop(1, dark ? '#14121F' : '#E6D7B5');
  x.fillStyle = sky; x.fillRect(0, 0, W, H);
  x.fillStyle = dark ? '#2A3B30' : '#6E8B5A'; x.beginPath(); x.moveTo(0, H * 0.55); x.bezierCurveTo(W * 0.25, H * 0.2, W * 0.55, H * 0.25, W * 0.7, H * 0.4); x.bezierCurveTo(W * 0.85, H * 0.5, W * 0.95, H * 0.35, W, H * 0.42); x.lineTo(W, H); x.lineTo(0, H); x.fill();
  // lattice tower on the ridge
  x.strokeStyle = dark ? '#8A8590' : '#5A4C38'; x.lineWidth = 3; x.beginPath(); x.moveTo(W * 0.43, H * 0.3); x.lineTo(W * 0.45, H * 0.06); x.lineTo(W * 0.47, H * 0.3); x.moveTo(W * 0.435, H * 0.2); x.lineTo(W * 0.465, H * 0.2); x.stroke(); x.fillRect(W * 0.44, H * 0.05, W * 0.02, H * 0.03);
  // a row of original bathhouse facades
  const fac = [['#E6D7B5', 'hip'], ['#C9A97A', 'tower'], ['#F2EFE8', 'dome'], ['#E6D7B5', 'flat'], ['#D8C49A', 'tower'], ['#A9432C', 'hip'], ['#F2EFE8', 'flat']];
  const bw = W / fac.length, base = H * 0.92;
  fac.forEach(([col, roof], k) => {
    const x0 = k * bw + bw * 0.06, w = bw * 0.88, h = H * (0.36 + (k % 3) * 0.05);
    x.fillStyle = col; x.fillRect(x0, base - h, w, h); x.strokeStyle = '#5A4C38'; x.lineWidth = 2; x.strokeRect(x0, base - h, w, h);
    x.fillStyle = '#A9432C';
    if (roof === 'hip') { x.beginPath(); x.moveTo(x0 - 6, base - h); x.lineTo(x0 + w / 2, base - h - h * 0.3); x.lineTo(x0 + w + 6, base - h); x.fill(); }
    if (roof === 'dome') { x.fillStyle = '#C46A3E'; x.beginPath(); x.arc(x0 + w / 2, base - h, w * 0.32, Math.PI, 0); x.fill(); x.fillStyle = '#4E7D5B'; x.fillRect(x0 + w / 2 - 5, base - h - w * 0.32 - 14, 10, 14); }
    if (roof === 'tower') { x.fillStyle = col; x.fillRect(x0, base - h - 30, w * 0.22, 30); x.fillRect(x0 + w * 0.78, base - h - 30, w * 0.22, 30); x.strokeRect(x0, base - h - 30, w * 0.22, 30); x.strokeRect(x0 + w * 0.78, base - h - 30, w * 0.22, 30); }
    if (roof === 'flat') { x.fillStyle = '#5A4C38'; x.fillRect(x0 - 3, base - h - 8, w + 6, 8); }
    x.fillStyle = dark ? '#4FC3FF' : '#2B4C9B';
    for (let r = 0; r < 2; r++) for (let cI = 0; cI < 3; cI++) x.fillRect(x0 + w * (0.14 + cI * 0.29), base - h + h * (0.2 + r * 0.38), w * 0.14, h * 0.22);
    x.fillStyle = '#4E7D5B'; x.fillRect(x0 + w * 0.4, base - h * 0.28, w * 0.2, h * 0.28);
  });
  x.fillStyle = dark ? '#3A3550' : '#9C8B6B'; x.fillRect(0, base, W, H - base);
  // steam
  x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 5; x.lineCap = 'round';
  for (let k = 0; k < 6; k++) { const sx = W * (0.1 + k * 0.16); x.beginPath(); x.moveTo(sx, base); x.bezierCurveTo(sx - 20, base - 30, sx + 20, base - 50, sx, base - 80); x.stroke(); }
}

const DEFAULT_SEATS = () => [
  { kind: 'human', name: 'Player 1', persona: 'random' },
  { kind: 'ai', name: '', persona: 'hotelier', level: 'normal' },
  { kind: 'ai', name: '', persona: 'speculator', level: 'normal' },
  { kind: 'ai', name: '', persona: 'banker', level: 'normal' },
];
// Game length on the New game screen (S3-09, S2-06): Short, Standard (24 months) and Full are three buttons over the same two
// settings, the mode and the year limit. A newcomer (nothing finished, nothing saved) starts on Standard, a player with a history
// on the Full game with no limit, as before. The minutes are the council's estimate for one person against three rivals.
const STANDARD_YEARS = 2;
const LENGTHS = [['short', 'Short: 12 months'], ['standard', 'Standard: 24 months'], ['full', 'Full game']];
const LENGTH_HINT = 'Short takes about 20 minutes, Standard about 40, and a Full game with no year limit 60 to 90.';
const newPlayer = () => !G.career.games && !hasSave();
const lengthKey = (st) => st.mode === 'short' ? 'short' : +st.years === STANDARD_YEARS ? 'standard' : 'full';
function setLength(st, v) {
  if (v === 'short') st.mode = 'short';
  else { st.mode = 'full'; if (v === 'standard') st.years = STANDARD_YEARS; else if (+st.years === STANDARD_YEARS) st.years = 0; }
}
// The portrait a human seat wears in setup: its own choice, unless a human seat above it has already taken that face (K-01).
const seatFace = (st, k) => { const p = st.seats[k]; return p.kind === 'human' && PERSONA_KEYS.includes(p.face) && !st.seats.some((q, j) => j < k && q.kind === 'human' && q.face === p.face) ? p.face : ''; };
function screenSetup(scr) {
  const st = G.setup || (G.setup = { seats: DEFAULT_SEATS(), mode: 'full', variant: 'standard', years: newPlayer() ? STANDARD_YEARS : 0, seed: '' });
  const seg = (key, opts) => `<div class="seg" role="group">${opts.map(([v, l]) => `<button type="button" data-seg="${key}" data-v="${v}" aria-pressed="${st[key] === v}">${l}</button>`).join('')}</div>`;
  const today = localDate(), dbest = G.career.daily[today], dstreak = dailyStreak(G.career, today);
  scr.innerHTML = `<div class="wrap"><h2>New game</h2><p class="goal">${esc(GOAL_TEXT)}</p>
    <div class="card daily"><h3 style="margin-top:0">Daily game</h3><p>Everyone who plays on the same date gets the same Short game: you and three rivals, the same deal and the same Headlines. Try to beat your own best net worth for today.</p>
      <p class="fine" id="dailynote">${dbest !== undefined ? `Today, ${esc(today)}: your best net worth is ${usd(dbest)}.` : `Today, ${esc(today)}: not played yet.`}${dstreak > 1 ? ` Daily streak: ${dstreak} days.` : ''}</p>
      <div class="row"><button type="button" class="btn" data-daily>Play today's daily game</button></div></div>
    <div class="card"><h3 style="margin-top:0">Barons (${st.seats.length} of 6)</h3><div id="seats">${st.seats.map((p, k) => `<div class="seat ${p.kind}" data-k="${k}" style="--seat:${TOKENS[k].color}"><span class="tk"></span>
      <div class="seg kind" role="group" aria-label="Seat ${k + 1} player type"><button type="button" data-kind="human" data-k="${k}" aria-pressed="${p.kind === 'human'}">Human</button><button type="button" data-kind="ai" data-k="${k}" aria-pressed="${p.kind === 'ai'}">AI</button></div>
      <input type="text" class="nm" aria-label="Seat ${k + 1} name" data-name="${k}" value="${esc(p.name)}" placeholder="${p.kind === 'ai' ? esc(PERSONAS[p.persona]?.who || 'AI baron') : 'Name'}" maxlength="18">
      ${p.kind === 'ai' ? `<select class="persona" aria-label="Seat ${k + 1} AI personality" data-persona="${k}"><option value="random">Random</option>${PERSONA_KEYS.map((x) => `<option value="${x}" ${p.persona === x ? 'selected' : ''}>${PERSONAS[x].name}</option>`).join('')}</select>
      <select class="level" aria-label="Seat ${k + 1} AI level" data-level="${k}">${LEVEL_KEYS.map((x) => `<option value="${x}" ${(p.level || 'normal') === x ? 'selected' : ''}>${LEVELS[x].name}</option>`).join('')}</select>
      <p class="blurb">${PERSONAS[p.persona] ? esc(PERSONAS[p.persona].blurb) : 'A personality drawn at random when play starts.'}${p.level && p.level !== 'normal' ? ` <em>${esc(LEVELS[p.level].name)}: ${esc(LEVELS[p.level].blurb)}</em>` : ''}</p>` : `<select class="persona" aria-label="Seat ${k + 1} portrait" data-face="${k}"><option value="">Portrait: Hat and coat</option>${PERSONA_KEYS.filter((x) => !st.seats.some((q, j) => j !== k && seatFace(st, j) === x)).map((x) => `<option value="${x}" ${seatFace(st, k) === x ? 'selected' : ''}>Portrait: ${PERSONAS[x].name}</option>`).join('')}</select><p class="blurb">Plays from this device.</p>`}
      <button type="button" class="iconbtn" data-rm="${k}" aria-label="Remove seat ${k + 1}" ${st.seats.length <= 2 ? 'disabled' : ''}>✕</button></div>`).join('')}</div>
      <button type="button" class="btn" data-add ${st.seats.length >= 6 ? 'disabled' : ''} style="margin-top:8px">Add a baron</button></div>
    <div class="card"><div class="row" style="gap:18px;align-items:flex-start">
      <div><strong>Game length</strong><br><div class="seg lens" role="group">${LENGTHS.map(([v, l]) => `<button type="button" data-seg="mode" data-v="${v}" aria-pressed="${lengthKey(st) === v}">${l}</button>`).join('')}</div></div>
      <label>Year limit (full game)<select data-years ${st.mode === 'short' ? 'disabled' : ''}>${[[0, 'No limit'], [1, '1 year'], [2, '2 years'], [3, '3 years'], [5, '5 years']].map(([v, l]) => `<option value="${v}" ${+st.years === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <div><strong>Rules</strong><br>${seg('variant', [['standard', 'Standard'], ['common', 'Common Ground']])}</div>
      <label>Seed (optional)<input type="number" data-seed value="${esc(st.seed)}" placeholder="random" style="width:130px"></label></div>
      <p class="fine" id="lenhint">${LENGTH_HINT}${newPlayer() ? ' New here? Short is the quickest first game.' : ''}</p>
      <p class="fine">Common Ground: base rent, fares, the utility and taxes feed a public treasury that pays everyone a dividend each month (inspired by the public-domain Landlord's Game, 1904).</p></div>
    <div class="row"><button type="button" class="btn ghost" data-back>Back</button><button type="button" class="btn primary" data-start>Start the game</button></div></div>`;
  scr.querySelectorAll('.seat').forEach((row, k) => { const tk = row.querySelector('.tk'), p = st.seats[k], f = artSrc(p.kind === 'ai' && p.persona !== 'random' ? 'face-' + p.persona : p.kind === 'ai' ? '' : seatFace(st, k) ? 'face-' + seatFace(st, k) : 'face-human');
    if (f) { const im = document.createElement('img'); im.className = 'seatface'; im.src = f; im.alt = ''; tk.append(im); } tk.append(R.tokenCanvas(k, 30, k + 1)); });
  scr.onclick = (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.kind) { st.seats[+b.dataset.k].kind = b.dataset.kind; if (b.dataset.kind === 'human' && !st.seats[+b.dataset.k].name) st.seats[+b.dataset.k].name = `Player ${+b.dataset.k + 1}`; screenSetup(scr); }
    else if (b.dataset.rm) { st.seats.splice(+b.dataset.rm, 1); screenSetup(scr); }
    else if (b.dataset.add != null) { st.seats.push({ kind: 'ai', name: '', persona: PERSONA_KEYS[st.seats.length % PERSONA_KEYS.length], level: 'normal' }); screenSetup(scr); }
    else if (b.dataset.seg === 'mode') { setLength(st, b.dataset.v); screenSetup(scr); }
    else if (b.dataset.seg) { st[b.dataset.seg] = b.dataset.v; screenSetup(scr); }
    else if (b.dataset.back != null) scene('title');
    else if (b.dataset.daily != null) startFromSetup(true);
    else if (b.dataset.start != null) startFromSetup();
  };
  scr.onchange = (ev) => {
    const t = ev.target;
    if (t.dataset.name != null) st.seats[+t.dataset.name].name = t.value.trim();
    if (t.dataset.persona != null) { const k = +t.dataset.persona; st.seats[k].persona = t.value; screenSetup(scr); scr.querySelector(`[data-persona="${k}"]`).focus(); }
    if (t.dataset.face != null) { const k = +t.dataset.face; st.seats[k].face = PERSONA_KEYS.includes(t.value) ? t.value : ''; screenSetup(scr); scr.querySelector(`[data-face="${k}"]`).focus(); }
    if (t.dataset.level != null) { const k = +t.dataset.level; st.seats[k].level = LEVELS[t.value] ? t.value : 'normal'; screenSetup(scr); scr.querySelector(`[data-level="${k}"]`).focus(); }
    if (t.dataset.years != null) st.years = +t.value;
    if (t.dataset.seed != null) st.seed = t.value;
  };
}
function startFromSetup(daily) {
  const save = hasSave();
  if (save) {
    openDialog(`<h2 id="dlg-title">Replace your saved game?</h2><p>Starting a new game replaces your saved game (${MONTHS[save.month]}, Year ${save.year + 1}). This cannot be undone.</p>
      <div class="btns"><button class="btn primary" data-replace>Replace</button><button class="btn" data-ok>Cancel</button></div>`, { name: 'replace' });
    $('#modal').querySelector('[data-replace]').addEventListener('click', () => { closeDialog(true); if (daily) beginDaily(); else beginSetupGame(); });
    return;
  }
  if (daily) beginDaily(); else beginSetupGame();
}
// Today's game: a Short game for you and the Hotelier, the Speculator and the Banker at Normal, seeded from the date (S3-03).
function beginDaily() {
  const date = localDate();
  if (!G.settings.tipsSeen) saveSettings();
  newGame({ seats: [{ kind: 'human' }, ...['hotelier', 'speculator', 'banker'].map((persona) => ({ kind: 'ai', persona, level: 'normal' }))], mode: 'short', variant: 'standard', years: 0, seed: dailySeed(date), daily: date, coach: true });
}
function beginSetupGame() {
  const st = G.setup;
  const seats = st.seats.map((p, k) => ({ kind: p.kind, name: p.name || undefined, persona: p.persona === 'random' ? undefined : p.persona, face: seatFace(st, k) || undefined, level: p.kind === 'ai' ? (p.level || 'normal') : undefined }));
  if (!G.settings.tipsSeen) saveSettings(); // a newcomer's tips are remembered from the first game on
  newGame({ seats, mode: st.mode, variant: st.variant, years: st.mode === 'short' ? 0 : +st.years, seed: st.seed !== '' ? +st.seed : undefined, coach: true });
}

function screenHelp(scr) {
  const tabs = [['rules', 'Rules'], ['seasons', 'Seasons'], ['cards', 'Cards'], ['controls', 'Controls']];
  scr.innerHTML = `<div class="wrap"><h2>How to play</h2><div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button class="btn" role="tab" data-tab="${k}" aria-selected="${G.helpTab === k}">${l}</button>`).join('')}</div>
    <div class="card" role="tabpanel">${helpHtml(G.helpTab)}</div><button class="btn primary" data-back>Back</button></div>`;
  scr.onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; if (b.dataset.tab) { G.helpTab = b.dataset.tab; screenHelp(scr); scr.querySelector(`[data-tab="${G.helpTab}"]`).focus(); } else if (b.dataset.back != null) scene(G.back === 'game' && G.s ? 'game' : 'title'); };
}
function screenAbout(scr) {
  scr.innerHTML = `<div class="wrap"><h2>About</h2><div class="card">${aboutHtml()}</div><button class="btn primary" data-back>Back</button></div>`;
  scr.onclick = (ev) => { if (ev.target.closest('[data-back]')) scene('title'); };
}
function screenSettings(scr) {
  const st = G.settings;
  const seg = (key, opts) => `<div class="seg" role="group" aria-label="${key}">${opts.map(([v, l]) => `<button type="button" data-set="${key}" data-v="${v}" aria-pressed="${String(st[key]) === String(v)}">${l}</button>`).join('')}</div>`;
  scr.innerHTML = `<div class="wrap settings"><h2>Settings</h2><div class="card">
    <p><strong>Sound</strong> <span class="fine">(the master switch)</span><br>${seg('sound', [[true, 'On'], [false, 'Off']])}</p>
    <p><strong>Sound effects</strong><br>${seg('sfx', [[true, 'On'], [false, 'Off']])} ${volSlider('vol')}</p>
    <p><strong>Music</strong><br>${seg('music', [[true, 'On'], [false, 'Off']])} ${volSlider('mvol')}</p>
    <p><strong>Ambience</strong><br>${seg('amb', [[true, 'On'], [false, 'Off']])} ${volSlider('avol')}</p>
    ${'vibrate' in navigator ? `<p><strong>Vibration</strong><br>${seg('haptics', [[true, 'On'], [false, 'Off']])}<br><span class="fine">A short buzz when you land, pay rent and finish a game. Off when Motion is Reduced.</span></p>` : ''}
    <p><strong>Motion</strong><br>${seg('motion', [['system', 'Follow system'], ['reduce', 'Reduced'], ['full', 'Full']])}</p>
    <p><strong>Text size</strong><br>${seg('text', [[1, '100%'], [1.25, '125%'], [1.5, '150%']])}</p>
    <p><strong>Theme</strong><br>${seg('theme', [['auto', 'Follow system'], ['light', 'Gilded day'], ['dark', 'Neon night']])}</p>
    <p><strong>AI speed</strong><br>${seg('ai', [['normal', 'Normal'], ['fast', 'Fast'], ['instant', 'Instant']])}</p>
    <p><strong>Auto end turn</strong><br>${seg('autoEnd', [[false, 'Off'], [true, 'On']])}<br><span class="fine">Ends your turn a moment after you land when you have nothing to build or lift. Manage and Trade stay open until then.</span></p>
    <div class="felts" role="group" aria-label="Dice tray felt"><strong>Dice tray felt</strong><div class="feltrow">${feltButtons(true)}</div><p class="fine">New felts are earned by playing. Your choice is shown on the table's dice tray.</p></div>
    <p><strong>First-game tips</strong><br><button type="button" class="btn" data-tips-again>Show tips again</button> <span class="fine" id="tipsnote" role="status"></span></p></div>
    <button class="btn primary" data-back>Back</button></div>`;
  scr.onclick = (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.set) { const k = b.dataset.set; let v = b.dataset.v; if (k === 'sound' || k === 'sfx' || k === 'music' || k === 'amb' || k === 'autoEnd' || k === 'haptics') v = v === 'true'; if (k === 'text') v = +v; st[k] = v; saveSettings(); unlock(); if (k === 'haptics' && v) haptic('land'); if ((k === 'sound' || k === 'sfx') && v) sfx('coin'); screenSettings(scr); scr.querySelector(`[data-set="${k}"][aria-pressed="true"]`).focus(); }
    else if (b.dataset.felt) { if (feltOpen(G.career, b.dataset.felt)) { st.felt = b.dataset.felt; saveSettings(); unlock(); screenSettings(scr); scr.querySelector(`[data-felt="${b.dataset.felt}"]`).focus(); } }
    else if (b.dataset.tipsAgain != null) { st.tipsSeen = false; st.tipsDone = []; G.tipsOn = !!G.s && !G.s.ended; saveSettings(); $('#tipsnote').textContent = G.tipsOn ? 'The tips will show when you are back at the table.' : 'The tips will show in your next game.'; }
    else if (b.dataset.back != null) scene(G.back === 'game' && G.s ? 'game' : 'title');
  };
  scr.oninput = onVolume;
}
// The three volume sliders (S5-07), shared by Settings and the quick mixer: each says its level aloud, and the effects
// slider plays a tick so the level can be judged (music and ambience are already playing, so they can be heard as they move).
const VOLS = { vol: 'Sound effects', mvol: 'Music', avol: 'Ambience' };
const volText = (k) => `${VOLS[k]} volume ${Math.round(G.settings[k] * 100)} percent`;
function volSlider(k, bare) {
  return `<label class="chk volume" style="display:inline-flex">${bare ? '' : 'Volume '}<input type="range" min="0" max="1" step="0.05" value="${G.settings[k]}" data-${k} aria-label="${VOLS[k]} volume" aria-valuetext="${volText(k)}" style="width:150px"></label>`;
}
let lastTick = 0;
function onVolume(ev) {
  const el = ev.target, k = el.dataset && Object.keys(VOLS).find((x) => el.dataset[x] != null);
  if (!k || el.type !== 'range') return;
  G.settings[k] = +el.value; saveSettings(); unlock();
  el.setAttribute('aria-valuetext', volText(k));
  const now = performance.now();
  if (k === 'vol' && now - lastTick >= 150) { lastTick = now; sfx('click'); }
}
// The felt swatches: open ones can be chosen, a locked one says in plain words how to earn it.
function feltButtons(pick) {
  return FELTS.map((f) => {
    const open = feltOpen(G.career, f.id), on = (G.settings.felt || 'green') === f.id;
    const sw = `<span class="swatch" style="background:radial-gradient(circle at 50% 40%, ${f.c[0]}, ${f.c[1]})" aria-hidden="true"></span>`;
    const lab = `<span class="fl">${esc(f.name)}<small>${open ? (on ? 'In use' : 'Open') : esc(f.need)}</small></span>`;
    return pick
      ? `<button type="button" class="feltbtn${open ? '' : ' locked'}" data-felt="${f.id}" aria-pressed="${on}" ${open ? '' : 'aria-disabled="true"'}>${sw}${lab}</button>`
      : `<div class="feltbtn${open ? '' : ' locked'}">${sw}${lab}</div>`;
  }).join('');
}
const pct = (w, g) => (g ? Math.round(w / g * 100) + '%' : '–');
const usd = (n) => '$' + n.toLocaleString('en-US');
function screenCareer(scr) {
  const c = G.career, n = Object.keys(c.ach).length, dailyDates = Object.keys(c.daily).sort();
  const rows = (list) => list.map(([label, r]) => `<tr><th scope="row">${esc(label)}</th><td>${r.games}</td><td>${r.wins}</td><td>${pct(r.wins, r.games)}</td></tr>`).join('');
  const table = (cap, list) => `<table class="t career-t"><caption>${cap}</caption><thead><tr><th scope="col">Type</th><th scope="col">Games</th><th scope="col">Won</th><th scope="col">Rate</th></tr></thead><tbody>${rows(list)}</tbody></table>`;
  const best = (label, v, fmt = usd) => `<div><dt>${label}</dt><dd>${v ? fmt(v) : 'None yet'}</dd></div>`;
  scr.innerHTML = `<div class="wrap career"><h2>Your career</h2>
    <p class="lede">${c.games ? 'Every finished game on this device adds to this page.' : 'Finish a game and your record begins here.'}</p>${G.careerLocked ? '<p class="fine">This record was written by a newer version of the game, so this version leaves it alone.</p>' : ''}
    <div class="card"><div class="bignums"><div><b>${c.games}</b><span>Games</span></div><div><b>${c.wins}</b><span>Won</span></div><div><b>${pct(c.wins, c.games)}</b><span>Win rate</span></div><div><b>${c.streak}</b><span>Win streak</span></div><div><b>${c.bestStreak}</b><span>Best streak</span></div></div></div>
    <div class="card"><h3>Bests</h3><dl class="bests">${best('Short-game net worth', c.bestShort)}${best('Full-game net worth', c.bestFull)}${best('Longest game', c.longest, (v) => v + ' months')}${best('Biggest single rent', c.biggestRent)}${best('Rivals sent bankrupt', c.bankrupted, String)}${best('Grand Resorts raised', c.resorts, String)}${best('Trades closed', c.trades, String)}</dl></div>
    <div class="card">${table('By game type', [['Full game', c.mode.full], ['Short game', c.mode.short], ['Standard rules', c.variant.standard], ['Common Ground', c.variant.common]])}
      ${table('By the hardest AI baron at the table', [['Easy', c.level.easy], ['Normal', c.level.normal], ['Hard', c.level.hard], ['No AI baron', c.level.none]])}
      ${table('Against each baron', PERSONA_KEYS.map((k) => [`${PERSONAS[k].name} (${PERSONAS[k].who})`, c.persona[k]]))}</div>
    <div class="card" id="dailycard"><h3>Daily games</h3>${dailyDates.length ? `<p class="fine">${dailyDates.length} day${dailyDates.length === 1 ? '' : 's'} played · streak ${dailyStreak(c, localDate())}</p><table class="t career-t"><thead><tr><th scope="col">Date</th><th scope="col">Best net worth</th></tr></thead><tbody>${dailyDates.slice(-7).reverse().map((d) => `<tr><th scope="row">${esc(d)}</th><td>${usd(c.daily[d])}</td></tr>`).join('')}</tbody></table>` : '<p class="fine">Play today\'s daily game from New game, and your best for each date is kept here.</p>'}</div>
    <div class="card"><h3>Achievements <span class="fine">${n} of ${ACH.length}</span></h3><ul class="achs">${ACH.map((a) => c.ach[a.id]
      ? `<li class="got"><span class="mark" aria-hidden="true">★</span><span><b>${esc(a.name)}</b><span class="d">${esc(a.text)}</span><small>Earned ${esc(c.ach[a.id])}</small></span></li>`
      : `<li><span class="mark" aria-hidden="true">☆</span><span><b>${esc(a.name)}</b><span class="d">${esc(a.text)}</span><small>Not yet</small></span></li>`).join('')}</ul></div>
    <div class="card"><h3>Dice tray felts</h3><div class="feltrow">${feltButtons(false)}</div><p class="fine">Choose a felt in Settings.</p></div>
    <div class="row"><button class="btn primary" data-back>Back</button></div></div>`;
  scr.onclick = (ev) => { if (ev.target.closest('[data-back]')) scene('title'); };
}
// What this game added to the career: personal bests, achievements and felts. Nothing when it added none.
function overCareer() {
  const r = G.gameRes, c = G.career;
  const dl = G.s && G.s.opts.daily && r && r.daily ? `<p class="daily-line" role="status"><strong>Daily game, ${esc(r.daily.date)}:</strong> you finished with ${usd(r.daily.worth)}${r.daily.first ? '.' : r.daily.worth >= r.daily.best ? ', your best for the day.' : `; your best for the day is ${usd(r.daily.best)}.`} Play it again to beat that.</p>` : '';
  if (!r || !c || !(r.records.length || r.earned.length || r.unlocked.length)) return dl + (c && c.games && r ? `<p class="fine career-line">Career: ${c.games} game${c.games === 1 ? '' : 's'}, ${c.wins} won.</p>` : '');
  return dl + `<div class="card newrec" role="status"><h3>Added to your career</h3><ul class="achs">${[
    ...r.records.map((x) => `<li class="got"><span class="ribbon">New personal best</span> ${esc(x)}</li>`),
    ...r.earned.map((id) => `<li class="got"><span class="mark" aria-hidden="true">★</span><span><b>${esc(ACH_BY_ID[id].name)}</b><span class="d">${esc(ACH_BY_ID[id].text)}</span></span></li>`),
    ...r.unlocked.map((id) => `<li class="got"><span class="mark" aria-hidden="true">✦</span><span><b>${esc(FELT_BY_ID[id].name)} felt</b> is open for the dice tray (Settings).</span></li>`),
  ].join('')}</ul><p class="fine career-line">Career: ${c.games} game${c.games === 1 ? '' : 's'}, ${c.wins} won.</p></div>`;
}
// Why the winner won (S3-13): the net-worth lines, who led and when it turned, and the biggest rent. Nothing for a game with no record.
function overWhy(s) {
  const lines = whyLines(s), chart = historyChart(s);
  return lines.length || chart ? `<div class="card why"><h3>How it was won</h3>${chart}${lines.map((l) => `<p>${esc(l)}</p>`).join('')}</div>` : '';
}
function screenOver(scr) {
  const s = G.s;
  const rank = s.ranking || s.players.map((p) => p.id);
  // A game dealt from a number can be dealt again from it (S3-11). Not a daily game, whose Play again already is the same deal, nor a resumed game, whose setup is not kept.
  const deal = Number.isFinite(s.seed) && !s.opts.daily && !!G.lastSetup;
  const story = endingStory(s), wface = faceArt(s.players[s.winner]);
  const portrait = wface ? `<img class="winface" src="${wface}" alt="">` : `<div class="winface monogram" aria-hidden="true">${esc(story.mono)}</div>`;
  scr.innerHTML = `<div class="wrap over"><div class="extra"><div class="mast">The Barons' Gazette</div><div class="dateline"><span>Extra!</span><span>${MONTHS[s.month]}, Year ${s.year + 1}</span><span>Hot Springs, Ark.</span></div></div>
    <div class="podium">${portrait}<div class="plinth"><span id="wintok"></span></div><div><div class="kicker">${esc(story.kicker)}</div><h2>${esc(s.players[s.winner].name)} wins!</h2></div></div>${story.epilogue ? `<p class="epilogue">${esc(story.epilogue)}</p>` : ''}<p class="lede">Game over: ${esc(s.endWhy || '')}. ${MONTHS[s.month]}, Year ${s.year + 1}, after ${s.monthsPlayed} month${s.monthsPlayed === 1 ? '' : 's'}.</p>
    <div class="card"><div class="tscroll"><table class="t results"><thead><tr><th>#</th><th>Baron</th><th>Net worth</th><th>Lots</th><th><span class="lg">Rent collected</span><span class="sm">Rent</span></th><th>Trades</th></tr></thead><tbody>
    ${rank.map((id, k) => { const p = s.players[id]; return `<tr><td>${k + 1}</td><td><div class="bn" data-tok="${id}"><span>${esc(p.name)}${p.kind === 'ai' ? ` <span class="fine">(${esc(PERSONAS[p.persona].name)}, ${esc(levelName(p))})</span>` : ''}</span></div></td><td>${p.out ? `${resigned(s, id) ? 'Resigned' : 'Bankrupt'} (month ${p.outRound})` : money(E.netWorth(s, id))}</td><td>${E.owned(s, id).length}</td><td>${money(p.stat.rentIn)}</td><td>${p.stat.trades}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="fine">Auctions ${s.stats.auctions} · trades ${s.stats.trades} · buildings raised ${s.stats.builds} · cards drawn ${s.stats.cards}</p></div>
    ${overWhy(s)}
    ${overCareer()}
    ${deal ? `<p class="fine seedline">Seed ${s.seed}. Same deal again plays these lots and cards once more; you can also type the seed under New game.</p>` : ''}
    <div class="row"><button class="btn primary" data-again>Play again</button>${deal ? '<button class="btn" data-same>Same deal again</button>' : ''}<button class="btn" data-career>Career</button><button class="btn" data-title>Title</button></div></div>`;
  $('#wintok').append(R.tokenCanvas(s.players[s.winner].token, 96, s.winner + 1)); $('#wintok canvas').style.cssText = 'width:96px;height:96px';
  scr.querySelectorAll('[data-tok]').forEach((td) => td.prepend(R.tokenCanvas(s.players[+td.dataset.tok].token, 26, +td.dataset.tok + 1)));
  scr.onclick = (ev) => { if (ev.target.closest('[data-again]')) newGame(G.lastSetup); else if (ev.target.closest('[data-same]')) newGame({ ...G.lastSetup, seed: s.seed }); else if (ev.target.closest('[data-career]')) { G.back = 'title'; scene('career'); } else if (ev.target.closest('[data-title]')) scene('title'); };
}

// ---------- game lifecycle ----------
function newGame(opts = {}) {
  const seed = opts.seed ?? G.nextSeed ?? ((Date.now() % 1e9) | 0);
  G.nextSeed = null;
  G.tipsOn = !!opts.coach && !G.settings.tipsSeen; // the first-run tips ride on games started from the setup screen
  G.lastSetup = { ...opts, seed: opts.daily ? seed : undefined };
  const s = E.createGame({ ...opts, seed });
  loadGame(s);
  saveGame();
  scene('game'); noSaveNote();
  return s;
}
function loadGame(s) {
  clearTimeout(G.coach.timer); G.coach = { rent: false, month: false, turns: 0, shown: null, key: '', timer: 0 }; G.gameRes = null; G.news = [];
  G.s = s; G.undo = []; G.queue = []; G.busy = false; G.rush = false; G.logSeen = s.log.length > 3 ? s.log.length - 3 : 0;
  R.view.tokens = []; R.view.flash = -1; R.view.cursor = -1;
  R.view.dice.a = s.dice[0] || 1; R.view.dice.b = s.dice[1] || 1;
  for (const k in shownCash) delete shownCash[k]; R.view.dice.pos = null; R.view.coins = []; R.view.drop = {}; R.view.puffs = [];
}

// Every button gets a small tick (a different one for Close and OK); the first gesture also wakes the audio.
function onAnyClick(ev) {
  unlock();
  const b = ev.target.closest && ev.target.closest('button');
  if (!b || b.disabled || b.id === 'b-sound') return;
  sfx(b.matches('[data-ok], [data-close]') ? 'close' : 'click');
}

// A hidden tab stops the AI clock and the sound; coming back picks both up again.
function onVisibility() {
  G.hidden = document.hidden === true;
  if (G.hidden) { clearTimeout(G.aiTimer); G.aiTimer = 0; suspendAudio(); } else { holdAudio('hidden', false); if (audio.ctx) unlock(); schedule(); }
}

// Another tab writing the save while this game is open: stop saving here and offer the way back to the newest save.
function onStorage(ev) {
  if (ev.key !== SAVE || ev.newValue === null || !G.s || G.scene !== 'game' || G.stale) return;
  G.stale = true; clearTimeout(G.aiTimer); G.aiTimer = 0; disarmBackGuard();
  openDialog(`<h2 id="dlg-title">Saved game changed</h2><p>Another tab saved over this game, so this tab has stopped playing to keep that save safe. Return to the title and press Continue to pick up the newest save.</p>
    <div class="btns"><button class="btn primary" data-stale>Return to title</button></div>`, { name: 'stale', closable: false });
  $('#modal').querySelector('[data-stale]').addEventListener('click', () => { G.stale = false; closeDialog(true); G.back = null; scene('title'); });
}

// ---------- input ----------
// The words of a tip follow the way the player is playing: keys, a finger or a mouse.
function setInput(mode) { if (G.input === mode) return; G.input = mode; if (G.tipsOn) coachRender(); }
function onKey(ev) {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  unlock(); setInput('key');
  const k = ev.key;
  if (G.dialog) {
    if (k === 'Escape') { ev.preventDefault(); if (!ev.repeat) closeDialog(); }
    else if (k === 'Tab') trapFocus(ev);
    else if (ev.repeat && (k === 'Enter' || k === ' ') && !/^(input|select|textarea)$/i.test(ev.target.tagName || '')) ev.preventDefault(); // a held Enter must not press the next button that takes the focus (S6-15)
    return;
  }
  if (G.scene !== 'game') { if (k === 'Escape' && G.scene !== 'title') scene(G.back === 'game' && G.s ? 'game' : 'title'); return; }
  const tag = (ev.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'select') return;
  const up = k.length === 1 ? k.toUpperCase() : k;
  // A key held down repeats: that must not end a turn, skip a move or reopen the Menu again and again (S6-15). Only the arrows and the zoom keys keep repeating.
  if (ev.repeat && !k.startsWith('Arrow') && !'+=-_0'.includes(k)) { if (k === ' ' || k === 'Enter' || up === 'P' || k === 'Escape') ev.preventDefault(); return; }
  if (up === 'P' || k === 'Escape') { ev.preventDefault(); openPause(); return; }
  if (k.startsWith('Arrow') && (ev.target === boardEl() || R.view.cursor >= 0)) {
    ev.preventDefault();
    const d = k === 'ArrowRight' || k === 'ArrowDown' ? 1 : -1;
    R.view.cursor = ((R.view.cursor < 0 ? (G.s ? G.s.players[G.s.turn].pos : 0) : R.view.cursor + d) + 32) % 32;
    const sp = SPACES[R.view.cursor], o = G.s && G.s.lots[R.view.cursor] ? G.s.lots[R.view.cursor].owner : -1;
    announce(`${sp.name}${sp.price ? ', ' + money(sp.price) : ''}${o >= 0 ? ', owned by ' + G.s.players[o].name : sp.price ? ', unowned' : ''}. Press Enter for the deed.`);
    draw(); return;
  }
  if (B.B3.on && !ev.shiftKey && (k === '+' || k === '=' || k === '-' || k === '_' || k === '0')) { ev.preventDefault(); if (k === '0') viewReset(); else { B.userZoom(k === '+' || k === '=' ? 0.8 : 1.25); viewMoved(); } return; }
  if (B.B3.on && ev.shiftKey && k.startsWith('Arrow')) { ev.preventDefault(); B.userPan(k === 'ArrowLeft' ? -0.25 : k === 'ArrowRight' ? 0.25 : 0, k === 'ArrowUp' ? -0.25 : k === 'ArrowDown' ? 0.25 : 0); viewMoved(); return; }
  if (k === ' ' && rushable()) { ev.preventDefault(); startRush(); return; }
  if (k === ' ' && G.busy && !G.waitingOk) { ev.preventDefault(); G.skip = true; return; }
  if ((k === 'Enter' || k === ' ') && ev.target === boardEl()) { ev.preventDefault(); openDeed(R.view.cursor >= 0 ? R.view.cursor : G.s.players[G.s.turn].pos); return; }
  const b = document.querySelector(`#actions .btn[data-key="${up}"]:not(:disabled)`);
  if (b) { ev.preventDefault(); b.click(); }
}
function trapFocus(ev) {
  const f = [...$('#modal').querySelectorAll('button:not(:disabled), input, select, [tabindex="0"]')];
  if (!f.length) return;
  const i = f.indexOf(document.activeElement);
  if (ev.shiftKey && (i <= 0)) { ev.preventDefault(); f[f.length - 1].focus(); }
  else if (!ev.shiftKey && i === f.length - 1) { ev.preventDefault(); f[0].focus(); }
}
// Looking round the 3D board (S4-21): drag to pan, wheel or pinch to zoom, + - and Shift+arrows from the keyboard, the sticks on a
// gamepad. The view button (labelled Reset the view while it is in use) and the next roll put the automatic camera back.
function viewMoved() { if (G.setVb) G.setVb(); camLoop(); draw(); }
function viewReset() { if (B.resetView()) viewMoved(); }
function wireLook(gl) {
  const pts = new Map();
  let last = null, pinch = 0, moved = 0;
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  gl.style.touchAction = 'none';
  gl.addEventListener('pointerdown', (ev) => { pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); last = { x: ev.clientX, y: ev.clientY }; moved = 0; if (pts.size === 2) pinch = dist(); });
  gl.addEventListener('pointermove', (ev) => {
    const p = pts.get(ev.pointerId); if (!p) return;
    if (ev.pointerType === 'mouse' && ev.buttons === 0) { pts.delete(ev.pointerId); return; } // the button was let go off the board
    const was = { x: p.x, y: p.y }; p.x = ev.clientX; p.y = ev.clientY;
    if (pts.size === 2) { const d = dist(); if (pinch > 0 && d > 0) { B.userZoom(pinch / d); viewMoved(); } pinch = d; moved = 99; return; }
    moved += Math.abs(p.x - was.x) + Math.abs(p.y - was.y);
    if (moved > 8) { B.userDrag(was.x, was.y, p.x, p.y); viewMoved(); if (gl.setPointerCapture) try { gl.setPointerCapture(ev.pointerId); } catch (e) { /* not capturable */ } }
  });
  const up = (ev) => { pts.delete(ev.pointerId); if (pts.size < 2) pinch = 0; if (moved > 8) { G.lookDrag = true; setTimeout(() => { G.lookDrag = false; }, 0); } };
  gl.addEventListener('pointerup', up); gl.addEventListener('pointercancel', up);
  gl.addEventListener('wheel', (ev) => { ev.preventDefault(); B.userZoom(Math.exp(ev.deltaY * (ev.deltaMode === 1 ? 0.05 : 0.0015))); viewMoved(); }, { passive: false });
}
// Gamepad (S4-21): A presses the focused button (the main one when nothing is focused), B closes a dialog or opens the Menu, Start
// opens the Menu, X skips ahead through the rivals' turns (or opens Manage on your own), the d-pad moves between buttons, the left
// stick pans the 3D board and the right stick zooms it. Standard mapping; polled only while a pad is connected.
const PAD_DEAD = 0.25;
function padFocusables() {
  const box = G.dialog ? $('#modal') : $('#actions');
  return box ? [...box.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)')].filter((e) => e.offsetParent !== null) : [];
}
function padStep(d) {
  const f = padFocusables(); if (!f.length) return;
  const i = f.indexOf(document.activeElement);
  f[i < 0 ? (d > 0 ? 0 : f.length - 1) : (i + d + f.length) % f.length].focus({ preventScroll: true });
}
function padPress(b) {
  if (G.scene !== 'game' || G.stale) { if (b === 0 && document.activeElement && document.activeElement.click) document.activeElement.click(); return; }
  if (b === 0) {
    const f = document.activeElement, inBox = f && (G.dialog ? $('#modal') : $('#actions')).contains(f);
    const target = inBox && f.matches('button, input') ? f : (G.dialog ? $('#modal') : $('#actions')).querySelector('.btn.primary:not(:disabled)');
    if (target) target.click();
  } else if (b === 1) { if (G.dialog) closeDialog(); else openPause(); }
  else if (b === 9) { if (!G.dialog) openPause(); }
  else if (b === 2) { if (rushable()) startRush(); else if (!G.dialog) { const m = document.querySelector('#actions .btn[data-key="M"]:not(:disabled)'); if (m) m.click(); } }
  else if (b === 12 || b === 14) padStep(-1);
  else if (b === 13 || b === 15) padStep(1);
}
function padPoll() {
  const pads = (navigator.getGamepads ? [...navigator.getGamepads()] : []).filter((p) => p && p.connected);
  if (!pads.length) { G.padLoop = false; return; }
  const was = G.padWas || (G.padWas = {});
  for (const p of pads) {
    const now = p.buttons.map((b) => !!(b && (b.pressed || b.value > 0.6)));
    now.forEach((on, i) => { if (on && !(was[p.index] || [])[i]) padPress(i); });
    was[p.index] = now;
    if (G.scene === 'game' && !G.dialog && B.B3.on) {
      const ax = (i) => (Math.abs(p.axes[i] || 0) > PAD_DEAD ? p.axes[i] : 0);
      const dx = ax(0), dz = ax(1), zz = ax(3);
      if (dx || dz) { B.userPan(dx * 0.03, dz * 0.03); viewMoved(); }
      if (zz) { B.userZoom(Math.exp(zz * 0.03)); viewMoved(); }
    }
  }
  requestAnimationFrame(padPoll);
}
function padStart() { if (G.padLoop) return; G.padLoop = true; requestAnimationFrame(padPoll); }
// The board space under a pointer event, in either board (-1 for none).
function spaceAtEvent(ev) {
  if (B.B3.on) { const p = B.boardPoint(ev.clientX, ev.clientY); return p ? R.hit(p.x, p.y) : -1; }
  const r = R.view.cv.getBoundingClientRect(); return R.hit(ev.clientX - r.left, ev.clientY - r.top);
}
function onBoardPointer(ev) {
  if (G.lookDrag || G.peeked) return; // the end of a drag, or of a held peek, is not a tap on a space
  unlock();
  if (G.busy && !G.waitingOk && !G.dialog) { G.skip = true; return; } // tap to skip the rest of a move
  const i = spaceAtEvent(ev);
  if (i >= 0) openDeed(i);
}
// A peek at a space (S1-07): a mouse over the board lights the space and shows a small card; on touch a finger held on a space
// (PEEK_HOLD ms, without moving) does the same until it lifts. Tap and click still open the full deed.
const PEEK_HOLD = 450, PEEK_MOVE = 10;
function hidePeek() {
  const el = $('#peek'); if (el) el.hidden = true;
  if (R.view.peek >= 0) { R.view.peek = -1; if (G.scene === 'game') draw(); }
}
function showPeek(i, x, y, touch) {
  const el = $('#peek'); if (!el || !G.s || G.dialog || i < 0) { hidePeek(); return; }
  if (R.view.peek !== i) { R.view.peek = i; draw(); el.innerHTML = peekHtml(G.s, i, touch); }
  el.hidden = false;
  const w = el.offsetWidth, h = el.offsetHeight, W = innerWidth, H = innerHeight, fit = (v, max) => Math.max(8, Math.min(max - 8, v));
  // a mouse card sits below and right of the pointer; a finger's sits above it, so the hand does not cover it
  const left = touch ? x - w / 2 : x + 16, top = touch ? (y - h - 56 < 8 ? y + 56 : y - h - 56) : (y + 22 + h > H - 8 ? y - h - 14 : y + 22);
  el.style.left = fit(left, W - w + 8) + 'px'; el.style.top = fit(top, H - h + 8) + 'px';
}
function wirePeek() {
  const wrap = $('#boardwrap'); let timer = 0, from = null;
  const stop = () => { clearTimeout(timer); timer = 0; from = null; };
  wrap.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType === 'mouse' || ev.target.id !== 'board' || !G.s || G.dialog) return;
    stop(); from = { x: ev.clientX, y: ev.clientY };
    timer = setTimeout(() => { timer = 0; const i = spaceAtEvent({ clientX: from.x, clientY: from.y }); if (i >= 0 && !G.lookDrag) { G.peeked = true; showPeek(i, from.x, from.y, true); } }, PEEK_HOLD);
  });
  wrap.addEventListener('pointermove', (ev) => {
    if (ev.target.id !== 'board' || !G.s) return;
    if (ev.pointerType === 'mouse') {
      if (ev.buttons || G.dialog || G.busy) { hidePeek(); return; }
      const i = spaceAtEvent(ev); if (i >= 0) showPeek(i, ev.clientX, ev.clientY, false); else hidePeek();
    } else if (from && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) > PEEK_MOVE) { stop(); if (G.peeked) { hidePeek(); setTimeout(() => { G.peeked = false; }, 0); } }
  });
  const up = (ev) => { stop(); if (G.peeked) { hidePeek(); setTimeout(() => { G.peeked = false; }, 0); } else if (ev.type === 'pointercancel') hidePeek(); };
  wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', up);
  wrap.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') hidePeek(); });
  wrap.addEventListener('contextmenu', (ev) => { if (ev.target.id === 'board' && G.input === 'touch') ev.preventDefault(); });
}
const boardEl = () => document.getElementById('board');
// Screen position of space i's centre (page coordinates), in either board.
function spaceScreen(i) {
  const c = R.center(i);
  if (B.B3.on) { const r = B.B3.canvas.getBoundingClientRect(), p = B.screenOf(c.x, c.y); return [r.left + p.x, r.top + p.y]; }
  const r = R.view.cv.getBoundingClientRect(); return [r.left + c.x, r.top + c.y];
}
// ---------- 3D table on/off ----------
function start3D() {
  const q = new URLSearchParams(location.search).get('gl');
  const pr = B.probe(q);
  G.glWhy = pr.why || ''; G.glName = pr.name || '';
  if (!pr.ok) return false;
  const off = document.createElement('canvas');
  R.setCanvas(off); R.resize(B.S, B.S, 1); R.view.pieces3d = true; R.view.cacheKey = '';
  const flat = $('#board');
  if (!B.init($('#boardwrap'), R.view.theme)) { R.setCanvas(flat); R.view.pieces3d = false; G.glWhy = 'init'; return false; }
  flat.id = 'board2d'; flat.hidden = true; flat.tabIndex = -1;
  const gl = B.B3.canvas; gl.id = 'board'; gl.tabIndex = 0; gl.setAttribute('role', 'img'); gl.setAttribute('aria-label', flat.getAttribute('aria-label'));
  gl.addEventListener('click', onBoardPointer);
  wireLook(gl);
  gl.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); fallback2D('lost'); });
  document.body.classList.add('gl');
  B.B3.closeUp = false; B.B3.instant = reduced(); // phones start on the whole board; the view button zooms in
  const vb = document.createElement('button'); vb.id = 'b-view'; vb.className = 'iconbtn'; vb.type = 'button';
  const setVb = () => { vb.setAttribute('aria-pressed', String(!B.B3.closeUp)); vb.setAttribute('aria-label', B.B3.user ? 'Reset the view' : B.B3.closeUp ? 'Show the whole board' : 'Close-up on the current baron'); vb.innerHTML = B.B3.closeUp
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6" stroke="currentColor" stroke-width="2.2" fill="none"/><path d="M15 15l5 5M10.5 8v5M8 10.5h5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>'; };
  setVb();
  vb.addEventListener('click', () => { if (B.B3.user) { viewReset(); return; } B.setCloseUp(!B.B3.closeUp); setVb(); layout(); camLoop(); });
  G.setVb = setVb;
  $('#b-sound').before(vb);
  return true;
}
function fallback2D(why) {
  if (!B.B3.on) return;
  B.destroy();
  $('#b-view')?.remove();
  const flat = $('#board2d'); flat.id = 'board'; flat.hidden = false; flat.tabIndex = 0;
  R.setCanvas(flat); R.view.pieces3d = false; R.view.W = 0; R.view.cacheKey = ''; R.view.texCache = null;
  R.view.dice.pos = null; R.view.tokens = []; R.view.coins = []; R.view.puffs = []; R.view.drop = {};
  document.body.classList.remove('gl'); G.glWhy = why;
  if (why === 'slow') toast('Switched to the flat board to keep play smooth', 2600);
  layout();
}

// ---------- Android Back guard (2026-12-10) ----------
// Android's Back (a swipe in from either side edge, or the Back key) leaves the page, and on a tab's first page it closes
// the tab, so a stray swipe would drop a game in progress. While a game is on the table it keeps one extra history entry:
// the first Back lands on it, closes an open dialog (or goes back to the table from Help or Settings opened from it) or
// says how to leave, and the next Back leaves as usual. The entry is pushed from a press (Chrome skips entries pushed
// without one) and never put back on its own, so the guard costs at most one extra Back. Inside the site player the entry
// belongs to the game's frame, which shares the tab's history.
const IS_ANDROID = /Android/i.test(navigator.userAgent || '');
const BG = { android: IS_ANDROID, armed: false, skip: 0, arms: 0, caught: 0 };
const BACK_NOTE = 'Go back again to leave the game.';
const onGuardEntry = () => { try { return !!(history.state && history.state.hsgGuard); } catch (e) { return false; } };
const backGuardLive = () => BG.android && !!G.s && !G.s.ended && !G.stale && (G.scene === 'game' || (G.back === 'game' && (G.scene === 'help' || G.scene === 'settings')));
function armBackGuard() {
  if (BG.armed || !backGuardLive()) return;
  try { history.pushState({ hsgGuard: 1 }, ''); BG.armed = true; BG.arms++; } catch (e) { /* history locked (sandboxed frame) */ }
}
function disarmBackGuard() {
  if (!BG.armed) return;
  BG.armed = false;
  // step off the entry, so the next Back leaves at once instead of landing on a guard that no longer guards anything
  if (onGuardEntry()) { BG.skip++; try { history.back(); } catch (e) { BG.skip--; } }
}
function onPopState() {
  const was = BG.armed;
  BG.armed = onGuardEntry();
  if (BG.skip) { BG.skip--; return; }
  if (!was || BG.armed) return;
  BG.caught++;
  hidePeek(); G.peeked = false; // a finger held on a space is let go
  if (G.dialog && G.dialogClosable) { closeDialog(); return; } // Back closes a dialog first, as everywhere on Android
  // Android hands the swipe's first touch to the page before it takes the swipe as Back; on a dialog's backdrop or its
  // Close button that touch has already closed the dialog, which is all the player meant
  if (performance.now() - G.dialogClosedAt < 700) return;
  if (!backGuardLive()) return;
  if (G.scene !== 'game') { scene('game'); return; } // Help or Settings opened from the table: back to the table, as Escape does
  saveGame(); // saved after every move already; once more costs nothing
  // a turn-based table has no clock to stop: it just says how to leave (floating, as an open auction or debt sheet covers the event slip)
  toast(BACK_NOTE, 2600, true); announce(BACK_NOTE);
}
for (const ev of ['pointerup', 'click', 'keydown']) document.addEventListener(ev, () => { if (BG.android && !BG.armed) setTimeout(armBackGuard, 0); }, { passive: true, capture: true }); // after the press's own handler, so Continue or Start arms the game it opens
window.addEventListener('popstate', onPopState);
window.addEventListener('pageshow', () => { BG.armed = onGuardEntry(); BG.skip = 0; });

// ---------- hooks ----------
function gameState() {
  return { scene: G.scene, dialog: G.dialog, game: G.s ? JSON.parse(JSON.stringify(G.s)) : null, settings: { ...G.settings }, busy: G.busy, rush: G.rush, waitingOk: G.waitingOk, actor: G.s ? E.actor(G.s) : -1, legal: G.s ? E.legal(G.s) : [], sounds: audio.played.slice(-10), audioErrors: audio.errors, audioError: audio.lastError, board: { W: R.view.W, H: R.view.H, dice: [R.view.dice.a, R.view.dice.b], mode: B.B3.on ? '3d' : '2d' } };
}
window.__game = {
  seed(n) { G.nextSeed = n | 0; if (G.s) { G.s.rng = (n >>> 0) || 1; } return true; },
  getState: gameState,
  // Android Back guard (see armBackGuard). {android: true|false} turns the Android behaviour (the guard and the html.android
  // edge insets) on or off for tests; {arm: true} arms it now if a game is live.
  backGuard(o) {
    if (o && typeof o.android === 'boolean') { BG.android = o.android; document.documentElement.classList.toggle('android', o.android); if (!o.android) disarmBackGuard(); G.h3d = null; layout(); }
    if (o && o.arm) armBackGuard();
    return { android: BG.android, armed: BG.armed, onEntry: onGuardEntry(), live: backGuardLive(), arms: BG.arms, caught: BG.caught };
  },
  career() { return JSON.parse(JSON.stringify({ career: G.career, locked: G.careerLocked, res: G.gameRes, felt: R.view.feltC ? R.view.feltC[0] : null })); },
  tips() { const el = $('#coach'); return { on: coachActive(), shown: !el.hidden, text: el.hidden ? '' : (el.querySelector('.coach-text')?.textContent || ''), tip: G.coach.shown, seen: G.settings.tipsSeen, done: G.settings.tipsDone.slice() }; },
  audioList,
  audioRender,
  audioState,
  setState(x) { const s = x && x.game ? x.game : x; if (!s || !s.players) return false; loadGame(JSON.parse(JSON.stringify(s))); store.set(SAVE, JSON.stringify(G.s)); scene(x.scene && x.scene !== 'game' ? x.scene : 'game'); return true; },
  isIdle() { return (!G.busy || G.waitingOk) && G.anim === 0 && !G.aiTimer && !drawQueued && !G.dlgAnim && !art.loading && !B.camBusy() && !G.imgWait; },
  spaceScreen(i) { return spaceScreen(i); },
  view() { return B.B3.on ? B.viewInfo() : null; },
  boardMode() { return { mode: B.B3.on ? '3d' : '2d', why: G.glWhy || '', gpu: G.glName || '' }; },
  force2D() { fallback2D('forced'); return !B.B3.on; },
  art() { return { list: ART_LIST.slice(), ready: art.ready, ms: art.readyMs || null, wanted: art.want.slice(), loaded: Object.keys(art.imgs), failed: art.failed.slice(), warmed: art.warmed.slice() }; },
  scene(n) { if (n === 'game' && !G.s) return false; G.back = G.s ? 'game' : 'title'; scene(n); return G.scene; },
  newGame(opts = {}) { const s = newGame(opts); return E.summary(s); },
  act(name, ...args) {
    const s = G.s;
    switch (name) {
      case 'do': { const r = perform(args[0]); return r; }
      case 'dice': if (s) E.forceDice(s, args[0], args[1]); return true;
      case 'card': if (s) E.forceCard(s, args[0], args[1]); return true;
      case 'ai': { if (!s) return false; const a = aiAction(s); return a ? perform(a) : false; }
      case 'aiPause': G.aiPaused = !!args[0]; if (!G.aiPaused) schedule(); else { clearTimeout(G.aiTimer); G.aiTimer = 0; } return G.aiPaused;
      case 'dicePos': { const D = R.view.dice, h = R.diceHome(); D.pos = args[0] ? args[0].map((p) => ({ x: h.x + p.x * h.gap, y: h.y + p.y * h.gap, lift: p.lift * h.size, rot: 0 })) : null; draw(); return h; }
      case 'fast': G.fast = !!args[0]; return G.fast;
      case 'sfx': unlock(); sfx(args[0], args[1] || {}); return audio.errors;
      case 'autoplay': {
        if (!s) return null; const n = args[0] || 1000;
        for (let k = 0; k < n && !s.ended; k++) { const a = aiAction(s); const r = E.apply(s, a); if (!r.ok) return { error: r.error, action: a }; }
        G.queue = []; R.view.tokens = []; afterAction([]); G.news = []; store.set(SAVE, JSON.stringify(s)); flushLog(); if (s.ended) scene('over'); else refresh();
        return E.summary(s);
      }
      case 'rent': return s ? E.rentOf(s, args[0], args[1] ?? 7) : null;
      case 'legal': return s ? E.legal(s) : [];
      case 'summary': return s ? E.summary(s) : null;
      case 'open': {
        const [what, arg] = args;
        if (what === 'deed') openDeed(arg); else if (what === 'manage') openManage(); else if (what === 'trade') openTrade(arg); else if (what === 'pause') openPause(); else if (what === 'mixer') openMixer(); else if (what === 'card') openDialog(`${cardHtml(arg, s)}<div class="btns"><button class="btn primary" data-ok>OK</button></div>`, { name: 'card' });
        return G.dialog;
      }
      case 'close': closeDialog(true); return true;
      case 'cursor': R.view.cursor = args[0]; draw(); return true;
      case 'pins': return Object.keys(G.s ? G.s.lots : {}).filter((i) => R.pinXY(+i)).map(Number);
      case 'tradeSet': { const st = G.trade; if (!st) return false; Object.assign(st, { to: args[0].to ?? st.to, give: new Set(args[0].give || []), get: new Set(args[0].get || []), giveCash: args[0].giveCash || 0, getCash: args[0].getCash || 0 }); refreshDialog(); return true; }
    }
    return null;
  },
};

// ---------- boot ----------
function boot() {
  document.documentElement.classList.toggle('android', IS_ANDROID); // keeps taps out of the Back-gesture edge strips (CSS --edge-guard)
  R.setCanvas($('#board'));
  $('#board').tabIndex = 0; $('#board').addEventListener('click', onBoardPointer); wirePeek();
  G.noSave = !store.works();
  loadSaveLock();
  loadCareer();
  loadSettings();
  G.input = matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';
  start3D();
  addEventListener('gamepadconnected', padStart);
  if (navigator.getGamepads && [...navigator.getGamepads()].some((p) => p && p.connected)) padStart();
  loadArt(() => {
    R.view.cacheKey = '';
    if (B.B3.on) B.setTheme(R.view.theme);
    if (art.on) document.body.classList.add('art');
    if (G.scene === 'game') { refresh(); layout(); } // the title already has its art (the image list is known up front)
    warmCards();
  });
  $('#coach').addEventListener('click', onCoachClick);
  $('#clock').addEventListener('click', (ev) => { const b = ev.target.closest('[data-season]'); if (b && !G.dialog && G.s) { unlock(); openDialog(`${seasonHtml(b.dataset.season)}<div class="btns"><button class="btn primary" data-ok>OK</button></div>`, { name: 'season' }); } });
  document.addEventListener('pointerdown', (ev) => setInput(ev.pointerType === 'touch' ? 'touch' : 'mouse'), true);
  $('#modal').addEventListener('click', onModalClick);
  $('#modal').addEventListener('input', onBidInput);
  $('#modal').addEventListener('keydown', onBidKey);
  $('#modal').addEventListener('click', onManageClick);
  $('#b-menu').addEventListener('click', () => openPause());
  $('#b-ledger').addEventListener('click', () => openLedger());
  $('#b-mix').addEventListener('click', () => openMixer());
  $('#b-sound').addEventListener('click', () => { unlock(); G.settings.sound = !G.settings.sound; saveSettings(); if (G.settings.sound) sfx('coin'); });
  document.addEventListener('click', onAnyClick, true);
  document.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('error', (ev) => { if (G.scene === 'game' && G.s && ev.error) recover(ev.error); });
  window.addEventListener('unhandledrejection', (ev) => { if (G.scene === 'game' && G.s) recover(ev.reason); });
  window.addEventListener('storage', onStorage);
  window.addEventListener('resize', () => { layout(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applySettings);
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', applySettings);
  scene('title');
}
window.__B3frames = () => { const a = B.B3.frames.slice().sort((x, y) => x - y); return a.length ? a[a.length >> 1] : null; };
boot();
