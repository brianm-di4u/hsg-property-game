# Bathhouse Barons: report

An original roll-and-move property-trading game set in Hot Springs, Arkansas, for 2–6 local
barons (any mix of humans and AI). Single self-contained `index.html` (172 KB), built from `src/`
with `node shared/tools/inline.mjs games/property-game`. Nothing is committed; the coordinator
reviews and commits.

## What was built
- **Our own board.** 32 spaces on a square loop: 22 lots in eight town districts in place of
  color groups (Frontier Valley, Roadside Attractions, The Ballparks, Park Avenue, Pleasant
  Street, The Clubs, Grand Hotels, Bathhouse Row), two transit lines (Diamond Jo Railroad,
  Streetcar Line), Hot Springs Water Co., the Thermal Water Tax, two Town Talk spaces and four
  corners (The Depot / Payday, Grand Jury Room, Free Bathhouse, Summoned to the Grand Jury).
  Each district has a color, a pattern and an icon; owners show as a strip with the seat number.
- **Rules (all ours).** Buy or send to auction (open ascending, $10/$50/$100 steps); Bathhouse
  Row lots are **federal leases**: auction only, half-price opening bid, no mortgage, $10 ground
  rent at each Payday. Whole district doubles base rent and allows building: three
  **bathhouses**, then a **Grand Resort** (one level per lot per turn, sell for half). Mortgage
  at half, lift at half + 10%. Doubles roll again; third double → Grand Jury (pay $50, Pardon or
  roll doubles; third failure pays and moves). Debt → sell/mortgage or bankruptcy (to a baron:
  everything passes, mortgages included; to the town: lots return unbuilt).
- **Tourism calendar.** A month passes each round. Racing season (Dec–May, Grand Hotels ×1.5),
  Spring training (Feb–Mar, Ballparks ×1.5), St. Patrick's parade (Mar, Clubs ×1.5), Running of
  the Tubs (Jun, Row ×1.5), Summer visitors (Jun–Aug, Attractions ×1.5), Film festival (Oct,
  Hotels ×1.5), Holiday Lights (Nov–Dec, Park Ave ×1.5), Quiet winter (Jan–Feb, Attractions
  ×0.5); festival months raise the Water Co. Board badges show ▲/▼ with the multiplier.
- **Event decks from town history.** 26 Headlines (one per month, town-wide: fires of 1878, 1905
  and 1913 that spare brick Grand Resorts, the 1923 flood, the GI Revolt, the 1967 shutdown,
  Racetrack Opening Day, Record Bath Year …) and 16 Town Talk cards. Every card shows a cited fact
  and labels its effect "Game effect"; the one invented card (Reform Pardon) says it's fictional.
- **Modes.** Full game (last baron standing, optional 1–5 year limit), Short game (12 months,
  two random non-Row lots each, net worth wins), and the **Common Ground** variant inspired by the
  anti-monopolist rules of the public-domain Landlord's Game (1904): base rent, fares, the utility
  and taxes feed a treasury that pays every baron an equal dividend each month.
- **AI.** Six fictional personas (Speculator, Hotelier, Banker, Showman, Preservationist,
  Gambler) scoring property value, liquidity (a reserve scaled to the worst rents on the board)
  and threat (what a lot is worth to an opponent about to complete a district). They buy, bid,
  build, raise cash, handle hearings and propose and evaluate trades (swaps that complete both
  sides, or cash deals), getting more willing to deal as a game drags on.
- **UI.** Canvas board (cached static layer, render on demand, token hops, tumbling dice, money
  pop-ups, calendar ring and Headline postcard in the center) with DOM panels: turn bar, action
  bar with key hints, player cards, town ledger, and dialogs for deeds, auctions, trades (compose,
  incoming with a hand-the-device prompt), manage, debt, cards and the menu. Title with a drawn
  Bathhouse Row skyline, setup (2–6 seats), help (Rules, Seasons, Cards, Controls), settings,
  about, game-over ranking.
- **Polish.** WebAudio dice, coins, card flip, gavel, build knocks, fanfare (quiet, mutable);
  light "Gilded day" and dark "Neon night" themes; reduced motion; text 100–150%; AI speed;
  live-region narration; autosave and Continue.

## Acceptance criteria
| AC | Status | Evidence |
|---|---|---|
| AC1 title | met | screens › title; smoke › loads to the title (hooks in ~60 ms) |
| AC2 help tabs, about | met | screens › help and about (MIT, Landlord's Game, patent 748,626) |
| AC3 layout both viewports | met | `checkLayout` in every screen and dialog test |
| AC4 setup 2–6 seats | met | screens › setup (six seats, human/AI, persona, mode, variant, start) |
| AC5 board, districts | met | smoke › board renders (25 ownable spaces) |
| AC6 dice, doubles, three doubles | met | rules › doubles roll again; three doubles go to the Grand Jury |
| AC7 Payday, Row ground rent | met | rules › payday and Row ground rent |
| AC8 buy | met | rules › roll, move and buy |
| AC9 auction | met | auction › open auction; highest bid wins and pays; no bids leaves the lot unowned |
| AC10 Row leases | met | auction › Row lease auction; rules › mortgage (Row refused) |
| AC11 rent table | met | rules › rent table (base, full district, levels 1–4, lines, utility, season, mortgaged) |
| AC12 build and sell | met | rules › build and sell (one level per turn, resort, half refund) |
| AC13 mortgage | met | rules › mortgage |
| AC14 seasons | met | calendar › months advance and seasons change rents (chips and badges) |
| AC15 Headlines | met | calendar › headline drawn and applied (Opening Day +$50; 1905 fire spares the resort) |
| AC16 Town Talk | met | calendar › town talk card (collect, advance with Payday, Pardon kept out of the deck) |
| AC17 Grand Jury | met | rules › grand jury hearing (bail, pardon, doubles, third failure) |
| AC18 debt, bankruptcy | met | debt › raise cash by mortgaging; bankruptcy to a baron; bankruptcy to the town |
| AC19 trading | met | trade › propose to an AI (fair accepted, lowball declined); hot-seat offer; built lots refused |
| AC20 personas | met | ai › personas decide differently (Speculator buys where Banker declines; auction ceilings $400 vs $295); ai › all-AI game; balance table |
| AC21 game end | met | debt › bankruptcy ends a two-player game (game-over screen); modes › year limit |
| AC22 short game | met | modes › short game deals two lots and ends after 12 months |
| AC23 Common Ground | met | modes › treasury and dividend |
| AC24 sourced facts | met | content › every deed and card shows a sourced fact; `tools/check-facts.mjs` 78/78 |
| AC25 real input | met | input › real clicks play several turns against the AI (6 turns, mouse only) |
| AC26 keyboard | met | input › keyboard-only: menus, three turns by keys, board cursor, deed, menu |
| AC27 touch | met | touch › tap a space for its deed (real CDP taps; every action button ≥ 44 px) |
| AC28 contrast | met | a11y › contrast light / dark (9 screens and dialogs each, 0 failures) |
| AC29 reduced motion | met | a11y › reduced motion makes moves instant |
| AC30 settings, storage blocked | met | a11y › settings persist; storage blocked still plays |
| AC31 save and resume | met | save › resume after reload (cash, positions, lots, month, RNG state) |
| AC32 live region | met | a11y › live region and audio mute |
| AC33 performance | met | perf › 60.1 fps animating, 172 KB, heap 9.5 MB, zero console errors or external requests |
| AC34 balance | met | `tools/balance.mjs` (below) |
| AC35 audio | met, not heard | sounds fire on events and mute works (a11y › live region and audio mute); nobody listened |

## Test results
`node shared/test-harness/run.mjs games/property-game --milestone final`: **83/83 passed**
(43 desktop at 1280×800, 40 mobile at 390×844), 72 screenshots. All were inspected through the
11 contact sheets in `screenshots/final/sheets/`, with full-size checks of the board at both
sizes, the mid-animation frame, the resort, the dark theme, the resumed game and the game-over
screen. Milestones m1–m4 were run and inspected along the way; 18 defects are logged and fixed in
DEV-PLAN §5. `screenshots/index.html` (the gallery) is current.

## Balance (`node games/property-game/tools/balance.mjs 800`, 4 AI barons, 120-month cap)
Every 4-of-6 persona combination, rotated through all seats.
| Metric | Result | Target |
|---|---|---|
| Months to a winner (median) | 50 (p10 33, p90 77) | 30–80 |
| Stalled games (cap reached) | 1.8% | ≤ 10% |
| First bankruptcy (median month) | 34 | 12–40 |
| Seat win rate 1 / 2 / 3 / 4 | 28.6 / 24.7 / 25.3 / 21.4% | 17–33% each |
| Speculator / Hotelier / Banker | 31.2 / 24.7 / 20.1% | 8–35% |
| Showman / Preservationist / Gambler | 31.3 / 18.2 / 24.5% | 8–35% |
| Trades per game | 2.81 | 0.5–6 |
| Auctions per game | 6.77 | ≥ 1 |
| Short game | 0 stalls, exactly 12 months | 12 |
| Common Ground, 3-year limit | 100% end; first bankruptcy by month 36 in 56% of games | ≥ 95% |
Builds per game 47; cards drawn 66. Two-player tables: median 54 months, seats 54/46%; six-player
tables: median 50 months, 8.7% stalls, seats 12–21% (all within ±8 pp of 1/6).

**Tuning done and outliers named:**
- Without late-game dealing about 10% of games stalled (nobody completed a district). The AI now
  raises its trade chance and lowers its margin after month 20; stalls fell to 1.8%.
- The Showman won 38% at first (trade-happy, low margin). Trade 0.7 → 0.4, margin 0.03 → 0.07,
  district taste 1.3 → 1.15: now 31%.
- **First-seat edge:** seat 1 wins 28.6% and seat 4 21.4%, inside the band but a 7-point spread.
  The lever is a small start bonus for later seats; not applied.
- **Six-player stalls 8.7%**, near the 10% edge: six barons split the districts more ways.
  The year-limit option ends such games by net worth.
- In two-player games the first bankruptcy is the end of the game, so its median (53) sits
  outside the four-player band by design.

## Performance
- `index.html` 172 KB (budget 2 MB); hooks ready in about 60 ms; 60.1–60.2 fps headless while
  four AI barons animate (token hops, dice, pop-ups) at both viewports; JS heap 9.5 MB.
- Render on demand: the static board is cached per size/DPR/theme; the rAF loop runs only while
  something moves, and `isIdle()` counts hops, dice, pop-ups and dialog pop-ins.
- Node engine: 800 AI games in about 22 s.

## Known gaps
- **Audio and screen readers were not checked by a person.** Sounds are short and quiet by
  default; narration was tested automatically only (live-region text).
- **Small text on phones.** At 390 px the board's names and prices are 7–8 CSS px (crisp at 2×
  DPR but small); tapping a space opens the full deed, which is the intended way to read it.
- First-seat edge and six-player stall rate (see Balance).
- No undo, no house-rule editor, no era boards (1880s/1940s/2020s ideas from game-hooks.md),
  no squatter-claim or Reform-track mechanics; Common Ground has no variant-specific AI.
- AI offers to a human are priced against a default persona's valuation and may lean slightly in
  the AI's favor (up to about $40 of value); humans can decline, and an AI makes at most two offers
  a month and never repeats a declined one.
- The input test uses the hook `act('fast', true)` to skip presentation delays (it doesn't change
  rules); all game actions in that test are mouse clicks and key presses.

## Data notes (not fixed, reported)
- **Oaklawn meet months:** the audited bank (hs-0470, Wikipedia) says the meet runs "December
  through May"; `research/oaklawn-and-racing.md` gives the 2019 meet as "late January to early
  May". The game's Racing season uses Dec–May from the bank.
- **Woodmen of Union purchase:** NPS says the National Baptist Convention bought it in 1948;
  Wikipedia/Preserve Arkansas say the National Baptist Association in 1950 (hs-0048). The deed
  states the buyer from the bank without a year.
- **hs-0033** gives "eighteenth" in words while hs-0034 has "18th"; the National Park card cites
  hs-0034 so `check-facts` can match the number.
- Lot facts for the Park Avenue motor courts, the Water Co. (1882), the thermal water tax (1877),
  the Depot and the 1947 grand jury, and the 1923 flood come from research files (no audited bank
  item); `check-facts.mjs` verifies the quoted phrase and every number against the file.
- The Landlord's Game facts (patent 748,626; anti-monopolist and monopolist rule sets) come from
  Wikipedia, cited in `research/town-content.md` §6; nothing in `research/` covers it.

## Harness requests
- **Inliner: `export const a = 1, b = 2;` exports only `a`.** The `export (const) (\w+)` regex
  takes the first name; later names silently become `undefined` in the bundle while Node runs
  fine. This caused a real bug here (tokens sent to `undefined` instead of the Grand Jury Room).
  Either support comma lists or fail the build.
- **Inliner: names with `$`** (`export const $ = …`) aren't matched by `\w+`, leaving a raw
  `export` in the bundle (a syntax error at load). Use `[\w$]+`.
- **`t.shot` and CSS transitions:** a fading toast or dialog can be captured mid-transition
  because `isIdle()` can't see CSS animations. A harness option to wait for
  `document.getAnimations()` to finish would remove per-game workarounds.
- **Windows EBUSY** (already in LESSONS): an old shell whose cwd was `screenshots/final` kept the
  folder locked; the runner wrote into the existing empty folder fine. A runner-side "clear the
  milestone folder's files" would avoid needing `rm -rf`.

## Files
`PRD.md`, `MECHANICS.md`, `DEV-PLAN.md` (milestones, hook spec, test matrix, defect log),
`SAMPLES.md`, `research/town-content.md`, `tools/balance.mjs`, `tools/check-facts.mjs`,
`tools/sim.mjs` (Node loader), `tests/*.test.mjs` (15 files plus helpers), `src/` (8 modules +
CSS). `reference-samples/` holds the six downloaded single files (git-ignored, never run).

## Visual campaign (2026-10-29)
The visual enhancement campaign is written up in [VISUAL-REPORT.md](VISUAL-REPORT.md) (plan: [VISUAL-PLAN.md](VISUAL-PLAN.md)).
In short:
- **The board** is now a printed 1930s board on an oak card table: a three.js 3D table on real GPUs, and a flat canvas
  fallback with the same art.
- **Art and pieces:** 31 painted space vignettes, a painted period map of the real valley with a pin at each lot's
  real place, and Blender die-cast tokens, bathhouse and resort pieces and dice.
- **Cards and portraits:** newspaper Headlines, postcard Town Talk cards, deeds with pictures, and persona portraits.
- **Game feel:** coin flights and counting cash, card flights, and tap-to-skip.

The rules, AI and saves are unchanged. The suite now has 93 tests (10 new) and passes 93/93 in each of three runs:
- on the GPU (`--gpu`);
- in software GL;
- from file:// (`--file-url`).

The single-file note in "What was built" no longer holds. `index.html` is 1.16 MB and loads painted art, fonts and the
piece atlas from `assets/`. Builds:
- `tools/build-art.mjs`, `build-fonts.mjs`, `build-sprites.mjs` and `build-three.mjs`;
- then `node shared/tools/inline.mjs games/property-game`.

## Update: repainted backgrounds (2026-11-02)

The title box-lid paintings (wide and tall) were repainted. The new source PNGs replace the `art-src/art.json` sources
(git-ignored; the workspace keeps copies of the old and new paintings in `reference/backgrounds/`) and were packed
with the usual tools. Older descriptions of these paintings in VISUAL-REPORT.md refer to the previous art.

`npm test`: 93/93 passed.

## Fix: Android Back gesture could leave the game (2026-12-10, branch `fix/android-edge-back`)

**Cause.** Android gesture navigation reads a touch that starts in the outer ~24 dp of either side edge and moves inward
as Back (a CSS px is a dp in Android Chrome). Back leaves the page, and when the game is the tab's first page it closes
the tab, which looks like the browser quitting. The same fault was reproduced on an Android 16 emulator with Spa City
Solitaire. Measured here with Chromium emulating Android at 412x915 and 915x412: Menu and Sound sat 12 px from the side
edges, Roll and Trade 6 px, and the board's spaces 6 px (portrait) and 14 px (landscape), so a sloppy tap on any of them
could leave the game. iPhones have no side-edge Back gesture.

**What changed (`src/styles/main.css`, `src/js/main.js`).**
- **Edge insets, Android only.** `html.android` is set from the user agent at boot. Under it `--edge-guard: 32px` and the
  table (`#app`) has 32 px of side padding, so the wood still reaches the edge but every button and the board start
  32 px in. `layout()` now reads `#app`'s padding instead of hard-coding 12/28 px, so the board shrinks to fit (portrait
  400 → 348 px wide). The phone's bottom-sheet dialogs pad their content and sticky button row by 32 px (Close, Propose
  and Done were 20 px from the right edge, now 34 px); the deed's coloured head and picture still span the sheet. The
  newspaper and postcard cards are unchanged (their buttons are centred). Before → after on Android: Menu 12 → 38 px,
  Sound 12 → 38 px (portrait) and 20 → 38 px (landscape), Roll and Trade 6 → 32 px, board 6 → 32 px (portrait) and
  14 → 32 px (landscape). iOS and desktop keep their layout to the pixel.
- **Board fits the site player's landscape frame, all platforms.** At 863x256 the wide layout's 300 px minimum board ran
  22 px off the top and the bottom. The minimum is now capped at the window height less the padding, so the board is
  232 px and fully on screen. Windows taller than 324 px are unchanged.
- **Back guard, Android only, while a game is on the table.** The first press (pointerup, click or key) on a live table
  pushes one history entry. A Back then lands on it: an open dialog that can be closed is closed (as Escape does); Help
  or Settings opened from the table go back to the table; otherwise the game saves and a floating toast says
  "Go back again to leave the game." (floating, because an open auction or debt sheet covers the event slip). The game is
  turn-based, so nothing needs pausing. If a dialog closed less than 700 ms before (Android hands the swipe's first touch
  to the page, which can close a dialog from its backdrop or Close button), the Back is absorbed quietly. The entry is
  never put back by itself, so the next Back leaves as usual and the next press re-arms. The title screen, screens opened
  from the title, the end of the game and the results never arm; reaching them steps off an armed entry. Inside the site
  player the entry belongs to the game's frame, which shares the tab's history.
- **Canvas context loss.** Not in this fix's scope for this game and not changed. The 3D table already falls back to the
  flat board on `webglcontextlost`; the flat board's cached static layer has no 2D `contextlost` handling (not tested here).

**Tests.** New `tests/android-edge.test.mjs` (android-01..04): with the Android class on, every control on the title and
in play at 412x915, 915x412 and 863x256 keeps 32 px from both sides (wide controls 12 px), the board keeps ≥ 24 px, and the
phone's deed, Manage, Trade and Menu sheets keep their buttons 32 px in with the deed head still full width; without
Android the board fits at 863x256 and keeps its old place at all three sizes and on desktop; the Back guard catches one
Back (game untouched, toast shown), closes the Menu without a toast, returns from Help to the table, then lets the next
Back leave; it is never armed on the title or Help from the title, and is disarmed by returning to the title and by the
end of the game. New hook: `backGuard(opts)` (DEV-PLAN §3, MECHANICS §11).

## Fix: short-landscape layout (2026-12-11, branch `fix/short-landscape-layout`)

**Problem.** The site's landscape player gives the game a frame about 863x256 CSS px (844x300 on some phones). The wide
layout's panel is ~420 px tall, so in that frame (all platforms, before the Android fix too) only the turn bar, the
event slip and the turn buttons were in view: the baron cards started at y 228 and ran 184 px below the frame, and the
town ledger's header sat at y 428, out of reach. The title's last row (Settings, About) ended at y 289 of 256
(y 309 of 300). Dialogs were capped at the frame's height and scrolled with their buttons at the end, so the deed's
Close sat at y 609, the Gazette's OK at y 481, the Volume sheet's Done at y 217-261, and the Menu showed only Resume and
How to play (Volume, Settings, Resign and Save and quit at y 202-402).

**Change (`src/styles/main.css` only, one block under `@media (min-width: 821px) and (max-height: 340px)`).** The
query matches only frames at most 340 px tall that use the wide layout, so every other size keeps its layout.
- The table: 5 px of top and bottom padding instead of 12 (the board grows: 232 → 246 px at 863x256, 276 → 290 px at
  844x300; a side space is 24.6 px across, was 23.2, and 29.0, was 27.6). The top bar's icon buttons are 40 px (were
  44) and it shows the phone's Ledger button, which opens the town ledger as a sheet; the panel's ledger is folded
  into it, as on a phone. The panel puts the turn bar across the top (its status and rent-risk lines share one line
  when they fit), then two columns: the first-run tips and the turn buttons on the left, the event slip and the baron
  cards at their phone size (two across, scrolling inside their column if six do not fit) on the right. The turn buttons
  drop their key hints, as on a touch screen, so the three share one row. In frames at most 280 px tall (863x256) the
  cards drop their "lots · worth" line so four fit (their label still reads it out). If the text size is raised to
  125 % or 150 % the panel scrolls rather than hiding anything.
- The title puts the lid beside its six buttons (on Android the title screen keeps the 32 px side inset).
- Dialogs use the whole height (6 px margin) and scroll inside; their button row sticks to the bottom, as on a phone
  (the auction's bid buttons included). The Menu's buttons go two across. Card pictures are 120 px tall, as on a phone.

**Measurements** (flat board, Android off; Android on gives the same heights, 18 px narrower panel).

| | 863x256 before | 863x256 after | 844x300 before | 844x300 after |
|---|---|---|---|---|
| board | 232 px, y 12-244 | 246 px, y 5-251 | 276 px, y 12-288 | 290 px, y 5-295 |
| turn buttons | y 174-218 | y 110-154 | y 174-218 | y 110-154 |
| baron cards | y 228-412 (cut) | y 142-251, all four in view | y 228-412 (cut) | y 142-295, all four in view |
| ledger | header at y 428 (out of view) | Ledger button, y 9-49 | header at y 428 | Ledger button, y 9-49 |
| title last row | y 245-289 (cut) | y 137-181 | y 265-309 (cut) | y 159-203 |
| deed Close / Gazette OK | y 609 / 481 | stuck at the sheet's foot | below the fold | stuck at the sheet's foot |

At 412x915, 915x412, 1280x800 and 1440x900 the boxes of the top bar, its buttons, the board, the panel, the turn bar,
the turn buttons, the cards and the ledger are identical before and after (flat board and 3D table, Android off and
on), and their screenshots are pixel-identical.

**Tests.** New `tests/short-landscape.test.mjs`: short-01 (flat board) and short-02 (3D table, `?gl=3d`) play a turn at
863x256 and 844x300 with Android off and on (tips showing, roll, buy, auction, end of turn, a rival's turn, and six
barons): every control fully in view, not covered, no two overlapping, at least 40 px, 32 px clear of the sides on
Android, the board whole and at least 230 px; the Ledger button shows. short-03 opens the deed, Manage, Trade, Menu,
Volume, a Gazette and a Town Talk card, the ledger and an auction with a human bidding: the dialog fits, its button row is
in view without scrolling, and every other control can be scrolled into view and tapped. short-04 checks the title.
short-05 checks that at 125 % and 150 % text every control can still be reached. short-06 checks that 412x915, 915x412,
1280x800 and 1440x900 keep their origin/main positions and the wide layout keeps its ledger in the panel.

## Mobile landscape player, 2026-12-11

Landscape frames up to 820 px wide and 520 px tall put the board on the left and turn controls on the right. The renderer measures its actual grid cell. Roll, Manage and Trade precede optional details. The town ledger opens from the toolbar.
