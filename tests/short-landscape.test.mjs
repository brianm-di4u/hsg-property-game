// Short landscape: the site's landscape player gives the game a frame about 863x256 (844x300 on some phones). Before
// 2026-12-11 the baron cards and the whole town ledger sat below that frame, and so did the title's last buttons and most
// dialogs' buttons (REPORT "Fix: short-landscape layout"). In such frames every control must be fully in view, none may
// cover another, tap targets stay >= 40 px, the board stays whole, and the Android insets of 2026-12-10 still hold.
// Every other size keeps its layout.
import { start, act, click, HUMAN_VS_AI, TWO_HUMANS } from './helpers.mjs';

const SIZES = [[863, 256], [844, 300]];
const GUARD = 32; // Android: controls keep this far from both side edges (see android-edge.test.mjs)
const BOARD_GUARD = 24;
const MIN_TAP = 40; // the short frame's icon buttons are 40 px (they are 44 elsewhere); everything else keeps 44
const SIX = [...HUMAN_VS_AI, { kind: 'ai', persona: 'showman' }, { kind: 'ai', persona: 'hotelier' }];

async function sizeTo(t, w, h) {
  await t.page.setViewportSize({ width: w, height: h });
  await t.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await t.waitForStable(30000);
}
const settle = async (t) => { await t.waitForStable(30000); await t.waitForAnimations(); await t.page.waitForTimeout(120); };

// Every visible control under root: its box, the part of it not clipped by a scrolling ancestor or the window, and
// whether a tap at its centre reaches it. scroll: first bring each one into view (centred) inside its scroller.
const probe = (t, root, scroll = false) => t.page.evaluate(([root, scroll]) => {
  const box = document.querySelector(root);
  const els = [...box.querySelectorAll('button, input, select, summary, [role=button]')].filter((e) => {
    const q = e.getBoundingClientRect(), cs = getComputedStyle(e);
    return q.width > 0 && q.height > 0 && cs.visibility !== 'hidden' && !e.closest('[hidden]');
  });
  return els.map((e) => {
    if (scroll) e.scrollIntoView({ block: 'center', inline: 'nearest' });
    const q = e.getBoundingClientRect();
    let v = { l: q.left, t: q.top, r: q.right, b: q.bottom };
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (/(auto|scroll|hidden)/.test(cs.overflowX + cs.overflowY)) { const pq = p.getBoundingClientRect(); v = { l: Math.max(v.l, pq.left), t: Math.max(v.t, pq.top), r: Math.min(v.r, pq.right), b: Math.min(v.b, pq.bottom) }; }
    }
    v = { l: Math.max(v.l, 0), t: Math.max(v.t, 0), r: Math.min(v.r, innerWidth), b: Math.min(v.b, innerHeight) };
    const full = v.r - v.l >= q.width - 0.6 && v.b - v.t >= q.height - 0.6;
    const at = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
    return { id: (e.id || e.className || e.tagName).toString().slice(0, 24), txt: (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24),
      l: q.left, t: q.top, r: q.right, b: q.bottom, w: q.width, h: q.height, gl: q.left, gr: innerWidth - q.right, full, hit: !!at && (at === e || e.contains(at)),
      chip: e.matches('#clock .chip'), slider: e.matches('input[type=range], input[type=checkbox]'), wide: q.width > innerWidth * 0.6 };
  });
}, [root, scroll]);

// The rules of item 1 for one screen. opts.scroll: controls may need scrolling into view (dialogs, large text).
async function checkScreen(t, tag, root, { android = false, scroll = false, overlap = true } = {}) {
  const list = await probe(t, root, scroll);
  t.expect(list.length > 0, `${tag}: controls found under ${root}`);
  for (const c of list) {
    const name = `${tag}: ${c.id} "${c.txt}"`;
    t.expect(c.full, `${name} fully in view [${c.l.toFixed(0)},${c.t.toFixed(0)},${c.r.toFixed(0)},${c.b.toFixed(0)}]`);
    t.expect(c.hit, `${name} is not covered`);
    // season chips are 18 px tall with a wider invisible margin, as in the wide layout before; sliders and checkboxes are unchanged
    if (!c.chip && !c.slider) t.expect(Math.min(c.w, c.h) >= MIN_TAP - 0.5, `${name} is at least ${MIN_TAP} px (${c.w.toFixed(0)}x${c.h.toFixed(0)})`);
    if (android) { const need = c.wide ? 12 : GUARD; t.expect(c.gl >= need - 0.5 && c.gr >= need - 0.5, `${name} clears the Back strips by ${need} (left ${c.gl.toFixed(0)}, right ${c.gr.toFixed(0)})`); }
  }
  // (boxes measured one scroll at a time are not comparable: measure the overlaps at one scroll position)
  const still = overlap && scroll ? await probe(t, root, false) : list;
  if (overlap) for (let i = 0; i < still.length; i++) for (let j = i + 1; j < still.length; j++) {
    const a = still[i], b = still[j];
    const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l), oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
    t.expect(!(ox > 0.5 && oy > 0.5), `${tag}: ${a.id} "${a.txt}" and ${b.id} "${b.txt}" do not overlap`);
  }
  return list;
}
// The board (flat canvas or 3D table) is whole, and on Android clear of the Back strips.
async function checkBoard(t, tag, android) {
  const b = await t.page.evaluate(() => {
    const e = [...document.querySelectorAll('#board, #boardwrap canvas.board3d')].find((x) => { const q = x.getBoundingClientRect(); return q.width > 0 && q.height > 0 && getComputedStyle(x).display !== 'none'; });
    if (!e) return null;
    const q = e.getBoundingClientRect();
    return { w: q.width, h: q.height, l: q.left, r: innerWidth - q.right, t: q.top, b: innerHeight - q.bottom };
  });
  t.expect(!!b, `${tag}: the board is measured`);
  if (!b) return;
  t.expect(b.t >= -0.5 && b.b >= -0.5 && b.l >= -0.5 && b.r >= -0.5, `${tag}: the board is inside the frame (top ${b.t.toFixed(0)}, bottom ${b.b.toFixed(0)})`);
  t.expect(b.w >= 230, `${tag}: the board keeps its size (${b.w.toFixed(0)} px)`);
  if (android) t.expect(b.l >= BOARD_GUARD - 0.5, `${tag}: the board clears the left Back strip (${b.l.toFixed(0)})`);
  return b;
}
async function checkTable(t, tag, android) {
  await settle(t);
  await checkScreen(t, tag, '#app', { android });
  const b = await checkBoard(t, tag, android);
  const p = await t.page.evaluate(() => { const e = document.getElementById('panel'); return e.scrollHeight - e.clientHeight; });
  t.expect(p <= 1, `${tag}: the panel needs no scrolling (${p} px over)`);
  return b;
}

// A whole turn at the table, in every short size, with Android off and on.
async function wholeTurn(t, mode) {
  const boards = [];
  for (const android of [false, true]) {
    await t.game('backGuard', { android });
    for (const [w, h] of SIZES) {
      await sizeTo(t, w, h);
      const tag = `${mode} ${w}x${h}${android ? ' android' : ''}`;
      await t.page.evaluate(() => { window.__G.settings.tipsSeen = false; window.__G.settings.tipsDone = []; }); // a newcomer again
      await start(t, { coach: true });
      await t.game('act', 'close');
      t.equal((await t.game('boardMode')).mode, mode, `${tag}: ${mode} board`);
      const tips = await t.game('tips');
      t.expect(tips.shown, `${tag}: the first-run tips strip shows`);
      boards.push(`${tag} ${(await checkTable(t, `${tag} roll with tips`, android)).w.toFixed(0)}`);
      await t.shot(`short-${mode}-${w}x${h}${android ? '-android' : ''}-tips`);
      await click(t, '[data-skip-tips]');
      await checkTable(t, `${tag} roll`, android);
      // the ledger is the top bar's button here
      t.expect(await t.page.locator('#b-ledger').isVisible(), `${tag}: the Ledger button shows`);
      t.expect(!(await t.page.locator('#logbox').isVisible()), `${tag}: the panel's ledger is folded into the button`);
      await t.game('act', 'dice', 1, 2);
      await act(t, { type: 'roll' });
      await settle(t);
      let s = await t.state();
      t.equal(s.game.phase, 'buy', `${tag}: landed on a lot for sale`);
      await checkTable(t, `${tag} buy`, android);
      await act(t, { type: 'decline' });
      await act(t, { type: 'pass' });
      for (let k = 0; k < 20 && (await t.state()).game.phase === 'auction'; k++) await t.game('act', 'ai');
      await settle(t);
      s = await t.state();
      t.equal(s.game.phase, 'post', `${tag}: after the auction`);
      await checkTable(t, `${tag} end of turn`, android);
      if (!android) await t.shot(`short-${mode}-${w}x${h}-post`);
      await act(t, { type: 'end' });
      await checkTable(t, `${tag} rival's turn`, android);
    }
  }
  t.log('board sizes: ' + boards.join(', '));
}

export const tests = [
  {
    name: 'rail-01 the landscape player keeps the whole board and turn buttons beside one another',
    viewports: ['mobile'],
    async run(t) {
      await t.game('backGuard', { android: true });
      await start(t, { coach: true });
      for (const [w, h] of [[783, 304], [587, 275], [720, 360]]) {
        await sizeTo(t, w, h);
        const fits = await t.page.evaluate(() => {
          const rect = sel => document.querySelector(sel).getBoundingClientRect();
          const board = rect('#boardwrap'), actions = rect('#actions');
          return board.height > 180 && board.width > 180 && board.right <= actions.left &&
            actions.height >= 44 && actions.bottom <= innerHeight && actions.right <= innerWidth - 31;
        });
        t.expect(fits, w + 'px: the board and actions fit together');
      }
    },
  },
  {
    name: 'short-01 a whole turn fits a short landscape frame (flat board)',
    viewports: ['desktop'],
    async run(t) {
      await wholeTurn(t, '2d');
      // six barons: the cards scroll inside their column, the buttons stay put
      for (const [w, h] of SIZES) {
        await sizeTo(t, w, h);
        await start(t, { seats: SIX, coach: true });
        await t.game('act', 'close');
        await checkTable(t, `six barons ${w}x${h}`, false);
        const cards = await t.page.evaluate(() => { const ol = document.getElementById('players'); return { n: ol.children.length, scroll: ol.scrollHeight > ol.clientHeight + 1, oy: getComputedStyle(ol).overflowY }; });
        t.expect(cards.n === 6 && (!cards.scroll || cards.oy === 'auto'), `six barons ${w}x${h}: every card can be seen ${JSON.stringify(cards)}`);
        await t.shot(`short-six-${w}x${h}`);
      }
      await t.game('backGuard', { android: false });
    },
  },
  {
    name: 'short-02 a whole turn fits a short landscape frame (3D table)',
    viewports: ['desktop'],
    url: 'index.html?gl=3d',
    async run(t) {
      await t.waitForStable(30000);
      if ((await t.game('boardMode')).mode !== '3d') { t.log('no WebGL here: the 3D table cannot be checked'); return; }
      await wholeTurn(t, '3d');
      await t.game('backGuard', { android: false });
    },
  },
  {
    name: 'short-03 dialogs fit: their buttons stay in view, the rest scrolls inside',
    viewports: ['desktop'],
    async run(t) {
      for (const android of [false, true]) {
        await t.game('backGuard', { android });
        for (const [w, h] of SIZES) {
          await sizeTo(t, w, h);
          const tag = `${w}x${h}${android ? ' android' : ''}`;
          await start(t);
          await t.game('act', 'close');
          const dialogs = [['deed', 1], ['manage'], ['trade', 1], ['pause'], ['mixer'], ['card', 'n-fire1913'], ['card', 't-water']];
          const check = async (what) => {
            await settle(t);
            const d = await t.page.evaluate(() => {
              const e = document.querySelector('#modal .dlg'); if (!e) return null;
              const q = e.getBoundingClientRect(), row = [...e.querySelectorAll(':scope > .btns:not(.plain)')].pop();
              document.querySelectorAll('[data-short-row]').forEach((x) => x.removeAttribute('data-short-row'));
              if (row) row.setAttribute('data-short-row', '');
              const r = row && row.getBoundingClientRect();
              return { t: q.top, b: innerHeight - q.bottom, row: r ? { t: r.top, b: r.bottom } : null };
            });
            t.expect(d && d.t >= -0.5 && d.b >= -0.5, `${tag} ${what}: the dialog is inside the frame ${JSON.stringify(d)}`);
            // the button row is in view without scrolling
            if (d && d.row) t.expect(d.row.t >= -0.5 && d.row.b <= h + 0.5, `${tag} ${what}: its button row is in view (${d.row.t.toFixed(0)}-${d.row.b.toFixed(0)})`);
            // (a dialog without a button row, the Menu, must fit whole)
            await checkScreen(t, `${tag} ${what} (no scrolling)`, d && d.row ? '[data-short-row]' : '#modal', { android });
            // every other control can be scrolled into view inside the dialog and tapped there
            await checkScreen(t, `${tag} ${what}`, '#modal', { android, scroll: true, overlap: false });
          };
          for (const what of dialogs) {
            await t.game('act', 'open', ...what);
            await check(what.join(' '));
            if (!android && w === 863) await t.shot(`short-dialog-${what.join('-')}-${w}x${h}`);
            await t.game('act', 'close');
          }
          // the ledger, from its top-bar button
          await click(t, '#b-ledger');
          t.equal((await t.state()).dialog, 'ledger', `${tag}: the Ledger button opens the town ledger`);
          await check('ledger');
          await t.game('act', 'close');
          // an auction with a human bidding: the bid buttons stick to the bottom
          await start(t, { seats: TWO_HUMANS });
          await t.game('act', 'close');
          await t.game('act', 'dice', 1, 2);
          await act(t, { type: 'roll' });
          await act(t, { type: 'decline' });
          t.equal((await t.state()).dialog, 'auction', `${tag}: auction open`);
          await check('auction');
          if (!android) await t.shot(`short-dialog-auction-${w}x${h}`);
        }
      }
      await t.game('backGuard', { android: false });
    },
  },
  {
    name: 'short-04 the title puts its six buttons in the frame',
    viewports: ['desktop'],
    async run(t) {
      for (const android of [false, true]) {
        await t.game('backGuard', { android });
        for (const [w, h] of SIZES) {
          await sizeTo(t, w, h);
          await t.game('scene', 'title');
          await settle(t);
          const list = await checkScreen(t, `title ${w}x${h}${android ? ' android' : ''}`, '#screen', { android });
          t.expect(list.length >= 6, `title ${w}x${h}: six buttons (${list.length})`);
          if (!android) await t.shot(`short-title-${w}x${h}`);
        }
      }
      await t.game('backGuard', { android: false });
    },
  },
  {
    name: 'short-05 at a larger text size every control can still be reached',
    viewports: ['desktop'],
    async run(t) {
      await sizeTo(t, 863, 256);
      for (const v of ['1.25', '1.5']) {
        await t.game('scene', 'settings');
        await click(t, `[data-set="text"][data-v="${v}"]`);
        await start(t, { coach: true });
        await t.game('act', 'close');
        await settle(t);
        await checkScreen(t, `text ${v} play`, '#app', { scroll: true, overlap: false });
        await checkBoard(t, `text ${v} play`, false);
        if (v === '1.5') await t.shot('short-text-150');
        await t.game('scene', 'title');
        await settle(t);
        await checkScreen(t, `text ${v} title`, '#screen', { scroll: true });
      }
      await t.game('scene', 'settings');
      await click(t, '[data-set="text"][data-v="1"]');
    },
  },
  {
    name: 'short-06 other sizes keep their layout',
    viewports: ['desktop'],
    async run(t) {
      await start(t);
      await t.game('act', 'close');
      // positions measured on origin/main before this change (flat board, no Android)
      const want = {
        '915x412': { board: [14, 12, 388, 388], topbar: [416, 12, 485], panel: [416, 485] },
        '1280x800': { board: [14, 12, 776, 776], topbar: [804, 12, 462], panel: [804, 462] },
        '1440x900': { board: [14, 12, 876, 876], topbar: [904, 12, 522], panel: [904, 522] },
        '412x915': { board: [6, null, 400], topbar: [6, 6, 400], panel: [6, 400] }, // (the phone's board height follows the panel's text)
      };
      for (const [k, v] of Object.entries(want)) {
        const [w, h] = k.split('x').map(Number);
        await sizeTo(t, w, h);
        const m = await t.page.evaluate(() => {
          const r = (id) => { const q = document.getElementById(id).getBoundingClientRect(); return [q.left, q.top, q.width, q.height].map((x) => Math.round(x * 10) / 10); };
          const vis = (id) => getComputedStyle(document.getElementById(id)).display !== 'none';
          return { board: r('board'), topbar: r('topbar'), panel: r('panel'), ledgerBtn: vis('b-ledger'), logbox: vis('logbox'), icon: r('b-menu')[2] };
        });
        t.equal(m.board.slice(0, v.board.length).map((x, i) => (v.board[i] === null ? null : x)), v.board, `${k}: the board is where it was`);
        t.equal(m.topbar.slice(0, 3), v.topbar, `${k}: the top bar is where it was`);
        t.equal([m.panel[0], m.panel[2]], v.panel, `${k}: the panel is where it was`);
        t.equal(m.icon, 44, `${k}: icon buttons stay 44 px`);
        t.equal([m.ledgerBtn, m.logbox], w > 820 && w > h ? [false, true] : [true, false], `${k}: the ledger is ${w > 820 && w > h ? 'in the panel' : 'the top bar button'} as before`);
      }
    },
  },
];
