// Android: a touch that starts inside the system Back-gesture strip at either side edge and moves inward is read as Back
// and leaves the game (REPORT 2026-12-10). On Android no button and no board space may start inside that strip, a stray
// Back while a game is on the table is caught once, and the board fits a phone on its side in the site player.
import { start, AI2, act, click } from './helpers.mjs';

const GUARD = 32; // CSS px kept clear at each side edge for buttons (Android's strip is 24 dp by default, ~32 dp at high sensitivity)
const BOARD_GUARD = 24; // the least a board space may sit from a side edge (the inset gives 32)
const SIZES = [[412, 915], [915, 412], [863, 256]]; // a phone upright, on its side, and on its side in the site player's frame

async function sizeTo(t, w, h) {
  await t.page.setViewportSize({ width: w, height: h });
  await t.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await t.waitForStable();
}
// Every visible control (and the board) with its distance to each viewport edge.
const controls = (t, root) => t.page.evaluate((root) => {
  const box = document.querySelector(root);
  return [...box.querySelectorAll('button, input, select, summary, [role=button], #board')].filter((e) => {
    const q = e.getBoundingClientRect(), cs = getComputedStyle(e);
    return q.width > 0 && q.height > 0 && cs.visibility !== 'hidden' && !e.closest('[hidden]');
  }).map((e) => {
    const q = e.getBoundingClientRect();
    return { id: e.id || e.className || e.tagName, txt: (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 24), w: q.width,
      l: q.left, r: innerWidth - q.right, t: q.top, b: innerHeight - q.bottom, board: e.id === 'board' };
  });
}, root);
function checkSides(t, tag, list) {
  const vw = t.page.viewportSize().width;
  for (const c of list) {
    const need = c.board ? BOARD_GUARD : c.w > vw * 0.6 ? 12 : GUARD;
    t.expect(c.l >= need - 0.5 && c.r >= need - 0.5, `${tag}: ${c.id} "${c.txt}" clears both side strips by ${need} (left ${c.l.toFixed(0)}, right ${c.r.toFixed(0)})`);
  }
}
const overflowX = (t) => t.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const bg = (t, o) => t.game('backGuard', o);
const settle = (t, ms = 150) => t.page.waitForTimeout(ms);
// A press on the turn bar (no control there): a user activation, which the guard needs before it may add a history entry.
async function tapTable(t) {
  const p = await t.page.evaluate(() => { const r = document.getElementById('turnbar').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await t.page.mouse.click(p.x, p.y);
  await settle(t);
}
const toastText = (t) => t.page.evaluate(() => { const e = document.getElementById('toast'); return e.classList.contains('show') ? e.textContent : ''; });
const clearToast = (t) => t.page.evaluate(() => { const e = document.getElementById('toast'); e.classList.remove('show'); e.textContent = ''; });
// What a caught Back must leave alone.
const snapshot = async (t) => { const s = await t.state(); const g = s.game; return [s.scene, g.turn, g.month, g.phase, g.log.length, g.players.map((p) => [p.cash, p.pos])]; };

export const tests = [
  {
    name: 'android-01 controls and board spaces stay out of the Back-gesture strips',
    viewports: ['desktop'],
    async run(t) {
      await bg(t, { android: true });
      t.expect(await t.page.evaluate(() => document.documentElement.classList.contains('android')), 'html.android set');
      for (const [w, h] of SIZES) {
        await sizeTo(t, w, h);
        await t.game('scene', 'title');
        await t.waitForStable();
        checkSides(t, `${w}x${h} title`, await controls(t, '#screen'));
        t.expect(await overflowX(t) <= 1, `${w}x${h} title: no sideways overflow`);
      }
      await start(t);
      await t.game('act', 'close');
      for (const [w, h] of SIZES) {
        await sizeTo(t, w, h);
        const tag = `${w}x${h} play`;
        const list = await controls(t, '#app');
        t.expect(list.some((c) => c.board), `${tag}: the board is measured`);
        checkSides(t, tag, list);
        for (const c of list.filter((x) => x.board || /b-menu|b-sound/.test(x.id))) t.expect(c.t >= -0.5 && c.b >= -0.5, `${tag}: ${c.id} inside the viewport (top ${c.t.toFixed(0)}, bottom ${c.b.toFixed(0)})`);
        t.expect(await overflowX(t) <= 1, `${tag}: no sideways overflow`);
        await t.shot(`android-${w}x${h}-play`);
      }
      // a phone's dialogs are bottom sheets the width of the screen: their buttons move in, the deed's coloured head does not
      await sizeTo(t, 412, 915);
      for (const what of [['deed', 1], ['manage'], ['trade', 1], ['pause']]) {
        await t.game('act', 'open', ...what);
        await t.waitForStable();
        await t.waitForAnimations();
        checkSides(t, `412x915 ${what[0]} dialog`, await controls(t, '#modal'));
        t.expect(await overflowX(t) <= 1, `412x915 ${what[0]} dialog: no sideways overflow`);
        if (what[0] === 'deed') {
          // (inside the sheet's border, as before)
          const d = await t.page.evaluate(() => { const e = document.querySelector('#modal .dlg'), a = e.getBoundingClientRect(), b = document.querySelector('#modal .deedhead').getBoundingClientRect(); return [a.left + e.clientLeft, a.right - e.clientLeft, b.left, b.right]; });
          t.expect(Math.abs(d[0] - d[2]) < 1.5 && Math.abs(d[1] - d[3]) < 1.5, `the deed's head still spans the sheet ${JSON.stringify(d)}`);
          await t.shot('android-412x915-deed');
        }
        await t.game('act', 'close');
      }
      await bg(t, { android: false });
      t.expect(!(await t.page.evaluate(() => document.documentElement.classList.contains('android'))), 'html.android cleared');
    },
  },
  {
    name: 'android-02 the board fits a phone on its side in the site player, on every platform',
    viewports: ['desktop'],
    async run(t) {
      await start(t);
      await t.game('act', 'close');
      for (const [w, h, edge] of [[863, 256, 14], [915, 412, 14], [412, 915, 6]]) {
        await sizeTo(t, w, h);
        const b = (await controls(t, '#app')).find((c) => c.board);
        t.expect(b && b.t >= -0.5 && b.b >= -0.5, `${w}x${h}: the board is inside the viewport (top ${b && b.t.toFixed(0)}, bottom ${b && b.b.toFixed(0)})`);
        t.expect(b && Math.abs(b.l - edge) < 1, `${w}x${h}: without Android the board keeps its place (left ${b && b.l.toFixed(0)}, want ${edge})`);
        for (const c of (await controls(t, '#topbar'))) t.expect(c.t >= -0.5 && c.b >= -0.5, `${w}x${h}: ${c.id} inside the viewport`);
        if (w === 863) await t.shot('board-863x256');
      }
      await sizeTo(t, 1280, 800);
      const b = (await controls(t, '#app')).find((c) => c.board);
      t.expect(b && b.w >= 700, `a desktop window keeps its big board (${b && b.w.toFixed(0)} px)`);
    },
  },
  {
    name: 'android-03 one stray Back is caught while a game is on the table',
    viewports: ['desktop'],
    async run(t) {
      // Put a page before the game so a Back that is not caught has somewhere to go.
      const url = t.page.url();
      await t.page.goto('about:blank');
      await t.page.goto(url, { waitUntil: 'load' });
      await t.page.waitForFunction(() => !!window.__game, null, { timeout: 10000 });
      await sizeTo(t, 412, 915);
      await start(t, {}, { fast: false }); // fast mode would clear the toast after 300 ms
      await t.game('act', 'close');
      await t.waitForStable();

      t.expect(!(await bg(t)).armed, 'off Android the guard never arms');
      await tapTable(t);
      let g = await bg(t);
      t.expect(!g.armed && !g.onEntry, 'off Android a press adds no history entry');

      await bg(t, { android: true });
      t.expect(!(await bg(t)).armed, 'not armed before a press');
      await tapTable(t);
      g = await bg(t);
      t.expect(g.armed && g.onEntry && g.live && g.arms === 1, `a press on a live table arms the guard ${JSON.stringify(g)}`);
      const before = await snapshot(t);

      await t.page.evaluate(() => history.back());
      await settle(t, 300);
      g = await bg(t);
      t.expect(g.caught === 1 && !g.armed, `the first Back is caught ${JSON.stringify(g)}`);
      t.equal(await snapshot(t), before, 'still on the table, the game untouched');
      t.expect(/again to leave/.test(await toastText(t)), 'a toast says how to leave');
      await t.shot('android-back-caught');

      // Back closes an open dialog before anything else, without the toast.
      await clearToast(t);
      await click(t, '#b-menu');
      await settle(t, 300);
      t.equal((await t.state()).dialog, 'pause', 'menu open');
      t.expect((await bg(t)).armed, 'the press that opened the menu re-armed the guard');
      await t.page.evaluate(() => history.back());
      await settle(t, 300);
      let s = await t.state();
      t.equal([s.dialog, s.scene], [null, 'game'], 'Back closed the menu and stayed on the table');
      t.equal(await toastText(t), '', 'no toast when Back closed a dialog');
      t.equal((await bg(t)).caught, 2, 'counted as caught');

      // Help opened from the table: Back returns to the table, as Escape does.
      await click(t, '#b-menu');
      await settle(t, 300);
      await click(t, '#modal [data-go="help"]');
      await settle(t, 800); // leaving the Menu closed it: a Back within 700 ms of that is taken as the same swipe and absorbed
      g = await bg(t);
      t.expect((await t.state()).scene === 'help' && g.armed && g.live, `Help from the table keeps the guard ${JSON.stringify(g)}`);
      await t.page.evaluate(() => history.back());
      await settle(t, 300);
      s = await t.state();
      t.equal([s.scene, s.dialog], ['game', null], 'Back from Help returned to the table');
      t.equal(await snapshot(t), before, 'the game still untouched');

      // Unarmed, Back leaves as usual.
      t.expect(!(await bg(t)).armed, 'not armed again until the next press');
      await t.page.evaluate(() => { setTimeout(() => history.back(), 0); }); // the page goes away under the call, so let it return first
      await t.page.waitForURL('about:blank', { timeout: 5000 });
      t.equal(t.page.url(), 'about:blank', 'the next Back leaves the page');
    },
  },
  {
    name: 'android-04 the guard steps aside on the title screen and when the game ends',
    viewports: ['desktop'],
    async run(t) {
      await start(t, { seats: AI2 });
      await t.game('act', 'close');
      await bg(t, { android: true });
      await tapTable(t);
      t.expect((await bg(t)).armed, 'armed in a live game');
      const len = await t.page.evaluate(() => history.length);

      await t.game('scene', 'title');
      await settle(t, 300);
      let g = await bg(t);
      t.expect(!g.armed && !g.onEntry && !g.live, `the title screen disarms and steps off the entry ${JSON.stringify(g)}`);
      t.equal(g.caught, 0, 'stepping off is not counted as a caught Back');
      await t.page.mouse.click(5, 5);
      await click(t, '[data-go="help"]');
      await settle(t);
      g = await bg(t);
      t.expect(!g.armed && !g.live, `presses on the title and on Help from the title do not arm ${JSON.stringify(g)}`);
      t.equal(await t.page.evaluate(() => history.length), len, 'no extra history entries');

      // Back to the table, then the human resigns a two-baron game: it ends at once.
      await t.game('scene', 'game');
      await t.waitForStable();
      await tapTable(t);
      t.expect((await bg(t)).armed, 'armed again at the table');
      await act(t, { type: 'resign' });
      await t.waitForStable();
      await settle(t, 300);
      const s = await t.state();
      g = await bg(t);
      t.expect(s.game.ended && !g.armed && !g.onEntry && !g.live, `the end of the game disarms ${JSON.stringify(g)} (scene ${s.scene})`);
      await t.page.mouse.click(5, 5);
      await settle(t);
      t.expect(!(await bg(t)).armed, 'a press after the game does not arm');
      t.equal((await bg(t)).caught, 0, 'nothing was caught along the way');
      await bg(t, { android: false });
    },
  },
];
