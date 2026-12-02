# PRTS

A Herdr layout styled after a tactical-game operator terminal: a HOME screen of flat, square, frosted-white tiles that summarize your spaces and agents, and a TERMINAL screen where one large translucent terminal fills the window. A node map drops down from the house button to jump between the two and open the side lists. Dark background, One Dark terminal colors, ice-blue accent.

![PRTS](preview.png)

## What you see

**TERMINAL** (shown at launch)
- Top bar, 48px, `#04070bd2`: back arrow (36px square) and house button (84x36, white 1px border) at left; command palette and settings squares at right. The bar drags the window.
- Below it, 8px/10px padding: one square console (radius 0, `#0b0f1552`, 1px `#ffffff33`, no shadow) holding a 22px title strip (`作戰終端 // <tab name>`, diamond, ice-blue corner brackets), the `prts-tabs` bar (40px: dark strip, flat slabs, selected tab paper-white `#ecebe7f0` with dark heavy text and a 3px left edge, agent status as diamonds: blocked orange blinking, done green, working blue), a 10px bracket foot, and the active tab's square panes (`terminal_opacity` 0.45, pane header on hover). Behind the console the wallpaper is dimmed by a top-to-bottom dark gradient (`#03060ac4` to `#05080e8c`).
- Hidden until opened: a 340px drawer at left (spaces list, agents list or the shipped `files`) and a 368px right panel (shipped `changes`).
- Node map popup, full width, 300px, `#05080eeb`, under the bar: a horizontal spine (36px band `#ffffff0a` with a 1px line at 152px) carrying six nodes 150px wide, 28px apart: 首頁 (home), 編隊 (squads), 幹員 (operators), 終端 (terminal, current), 基建 (base), 任務 (missions). Each node is a circle on the spine with a dashed stem to an icon and a label, alternating above (編隊, 終端, 基建) and below (首頁, 幹員, 任務). 終端 is larger, with two concentric rings (170px and 104px) and a diamond icon. Caption `PRTS // NODE MAP` bottom-right in 10px mono.
- Floating card bottom-right, 230px, only while another agent is blocked or done: dark 22px strip "前往上一次作戰" over a paper slab with the space name and 需介入 / 已完成.

**HOME** (laid out on the designer's 1512x982 frame, scaled to the window; no top bar content)
- 40px transparent header: drags the window, leaves the traffic lights free. No icons, no resources: only a date line above the terminal tile (`YYYY/MM/DD HH:mm`, Kode Mono Bold 16px `#eff3f3` if installed else Geist Mono, 178px and 244px rules at 3px).
- Right cluster, white tiles `#fbfbfb` (tan `#b69766` for 調度 / 待處理, dark `#363636cc` 倉庫, a decorative dark block), titles in AaXingGui (Hiragino Sans W8 when it is not installed), flat `#3c3c3c`:
  - 終端 (597x200): dark block with the working-agent count (84px, hard 8px shadow), 運行/total strip, 當前 arrow tag, active tab name, space / machine in small gray text, status label with blinking diamond.
  - 編隊 (spaces count + caption) and 幹員 (角色管理, agents count), with the designer's stripe marks; a dark decorative block beside them.
  - 調度 and 待處理: 等待 (blocked) and 完成 (done); red 需介入 badge and blinking diamond when something is blocked, else 全員正常.
  - 任務 (nine cells, one lit per working agent), 基建 (git branch, tab-count badge), 倉庫 (terminal count).
- Left cluster, tilted the other way: VOICE (most urgent agent), BREAKING NEWS (newest agent that is done or blocked, else a dim line), 好友, 檔案.
- Perspective, after the game's: each cluster is a plane turned about a vertical axis, one projective map (`mapPt` in `main.js`) for x and y: `u = x - x0`, `den = 1 + q*u`, `X = x0 + (1 + q*span)*u/den`, `Y = 470 + (y - 470)*s0/den`. Vertical edges stay vertical; the near side is wider and taller. Right cluster `x0 844, span 668, q -0.00035, s0 0.93` (near side right); left cluster `x0 43, span 450, q 0.00038, s0 1.171` (near side left). Measured on the game screenshot: right heights grow about 1.3-1.45x and the x step about 1.5x from the left to the right edge; left heights shrink to about 0.85-0.89. The faces are `paint_path` quads (exact corners, hover colour changes stay free). Everything else on a tile (text, numbers, stripes, icons, badges, the grid of cells) is one SVG per tile: quads go through the map exactly, each text and icon gets the local affine (Jacobian of the map at its centre). Herdr has no transform API, so the SVG is written to `<app home>/cache/prts/<content hash>.svg` and shown with `image()`; the folder is emptied on init and a layer shows once its file is written (the face is drawn meanwhile). resvg only sees system fonts, so the SVG uses Hiragino Sans 800 (AaXingGui first when installed), Avenir Next for digits and Menlo for mono text. Blinking diamonds and the 需介入 badge are separate SVG layers with an opacity loop. A translucent offset quad is the drop shadow.
- Footer, 20px: `RHODES ISLAND // PRTS · PRIMITIVE RHODES ISLAND TERMINAL SERVICE`.
- Background: root gradient `#0b1016` → `#12202c` at 135°, plus an optional still image on node `art`.
- An editor band above the terminal tabs, hidden until you open a file: one nvim for the whole window, a tabpage per space, with a draggable border between it and the terminal below. The Files drawer (`d-files`) sits on its left; clicking a file opens it there.

## How it behaves

- Agent status: blocked = orange diamonds blink on 編隊 / 幹員 / 調度, red clock badge on 調度, the node map's 幹員 icon gets a diamond, the floating card says 需介入. Done = 完成 count and the card says 已完成. Working = 終端 count, one lit cell per working agent on 任務. Idle = counted, nothing lights.
- Screen switches: a transition card covers the switch, since layout nodes can't animate: `#1a1c1f` at 92% fades in over 120ms, holds, fades out over 250ms (closed by 800ms). Emblem (220px) at the centre, 1px white lines growing in from the left edge with 10px square nodes, a 5x4 dot grid and a 1px vertical line with a 22px yellow (`#e8c21a`) square on the right, and a random tip in white near the bottom. Drawn in `overlays.js`. The node map fades in (220ms) and out (180ms); the boot splash fades in (350ms).
- `cmd-.` toggles HOME / TERMINAL. `cmd-;` or the house button opens the node map; Esc, a click outside, or picking a node closes it.
- Tiles and icon-bar items: 終端 → TERMINAL; 編隊 → spaces drawer; 幹員 → agents drawer (grouped); 調度 / 待處理 / 任務 → agents drawer (priority sort); VOICE and BREAKING NEWS → TERMINAL focused on that agent; 好友 → spaces drawer; 檔案 → Files drawer; 基建 → Files drawer and Changes panel together; 倉庫 → terminal picker; 首頁 → HOME. The icon for whatever is open is ice blue.
- Back arrow closes the open drawer or panel, else goes HOME.
- Launch (about 5.3s, once per app run, click skips): a full-window dark screen `#141619` with a 64px footer strip. First a yellow (`#e8c21a`) wireframe geodesic sphere, 440px, turning slowly, around a 130x200 outlined card (服務器 / 泰拉 / #0), caption 正在嘗試與 Rhodes Island 取得神經連接, while two 2px yellow lines grow over 3s, one from the left edge and one from the right edge, both toward the sphere (the left one carries the percent counter). At 3.3s it cross-fades to the emblem (300px) on a thin horizontal rule with a 5x4 dot grid to its right and a random usage tip near the bottom; it fades out from 4.8s.
- When an agent turns `done` (finished while you weren't looking), a window over the whole app with a 320px banner at its vertical centre (a click anywhere dismisses it): a translucent band (`#111111d9`, 180px) opens from the middle in 280ms; the whole group (300px emblem, 16px gap, then 任務 / 完成 (Hiragino W8, 110px, two lines) with small MISSION / ACCOMPLISHED (34px Avenir Next heavy) beside it, inside four thin 2px corner brackets) is centred horizontally in the window (measured: 793px left of the emblem, 790px right of the brackets at 3360px wide) and vertically on the band, the emblem breaking out of the band; the agent's space and title in 11px mono at the band's bottom-right. It fades at 3.9s; a click focuses that agent. Drawn in `overlays.js`.
- Notifications (every `notify()` and Herdr's own toasts, e.g. an agent finishing) are drawn by `mods/prts-toast` in the 前往上一次作戰 card style: a 22px dark strip with a blinking diamond and the kind (警報 / 注意 / 行動完成 / PRTS 通知, red / orange / green / blue by level) over a paper slab with a 3px colored left edge, title (Hiragino 15px) and body. They slide in from the right (60px, 260ms) and fade in; click runs the toast's action. The floating 前往上一次作戰 card slides in the same way whenever its agent or state changes.
- Neither takes the keyboard (they are `window` overlays), so typing continues underneath.
- Motion is native `.loop` / `.transition`: halftone dots, drifting particles, breathing status dots and rings. The only timer is the clock, once a minute.
- Clicking a file in Files opens it in the editor (`nvim --server <sock> --remote`, absolute path), shows the band and moves focus into it. Each space gets its own tabpage (`:tcd` to the space folder); switching space shows that space's tabpage, or hides the band if it has none. `:qa` hides the band; the next file starts nvim again.
- `cmd-shift-e` shows or hides the band, `cmd-e` moves focus between the editor and the terminal below (`pane.go` cannot leave a terminal block), `cmd-w` closes the editor buffer when the editor has focus and is the normal `tab.close` otherwise (stock `cmd-w` would close the tab under the editor). `herdr-app do prts.open` opens the path in `/tmp/prts-open-<uid>.open` (mod commands take no arguments).
- Remote spaces are not supported: a click there still shows the read-only preview.
- The Files tree stays on the space folder while the editor has focus.
- The TERMINALS count on HOME skips the editor terminal.

## Built from

- `layouts/prts.json`: root column (theme `prts`, no title bar, traffic lights at 14,12) → `art` column (background image) → two siblings `home` and `term`. Switching screens is `layout.show` / `layout.hide` on them, so terminals and mod copies stay alive. `term` = `nav` block + `work-body` row (`drawer` stack of `d-spaces` / `d-agents` / `d-files`, `console` column with `strip`, `tabs`, `main` tab block and `foot`, `panel` stack of `changes`), floating `lastop`.
- `mods/prts`: one mod, drawn by `props().role`: `top` (HOME drag strip), `menu` (the whole HOME stage), `footer`, `nav`, `navpop`, `lastop`. The node map is `openOverlay({kind: "popup", frame: "none", width: 1, height: 300, at: {x: 0, y: 48}, props: {role: "navpop"}})`. Commands for `keys.json`: `prts.toggle`, `prts.nav`, `prts.home`, `prts.term`, `prts.squads`, `prts.roster`, `prts.missions`, `prts.base`, `prts.boot` (replay the splash), `prts.mission` (preview the banner). Roles `boot` and `mission` are `openOverlay({kind: "window", frame: "none"})`; the `nav` copy opens `boot` from `init` once (flag on `globalThis`), and `top` / `nav` call a status watcher from `render` that keeps the last status per agent address on `globalThis`, so the two screens fire one banner.
- `mods/prts-spaces`, `mods/prts-agents`: clones of the shipped `spaces` and `agents` mods, restyled for the drawer as game-style squad / operator lists: dark 26px strip header (`編隊 // SQUAD`, `幹員 // OPERATOR`) with a diamond, small mono group labels with a thin rule, and flat square slabs per row (paper-white active row with heavy Hiragino name and a 3px colored left edge, dark translucent slabs for the rest). Status is a diamond: blocked orange blinking, done green, working blue pulse, idle none. Branch / ahead-behind stay as small mono text.
- `mods/prts-toast`: the toast renderer, chosen by the layout root's `"toast": "prts-toast"`.
- `mods/prts-tabs`: a copy of Herdr's shipped `tabs` restyled; roles by `props.role`: none = tab bar, `strip` = title strip, `foot` = bracket strip. Same behavior as `tabs` (select, close, rename, drag, + menu, Files / Changes).
- Shipped mods used as is: `pane`, `files`, `changes`, `picker`.
- `herdr` API: `spaces`, `agents`, `panes`, `terminals`, `layout`, `shared` / `setShared` (`agents.sort`), `run`, `openOverlay` / `closeOverlay`, `nextCommand`.
- Emblem: `mods/prts/emblem.svg`, an original triangle with a diamond mark and a PRTS wordmark. If `backgrounds/prts-emblem.png` exists in the Herdr home (checked with `fs.stat` when the splash or banner opens), that image is used instead, so a person can supply their own emblem locally without it being part of the layout.
- `mods/prts/geo.svg`: the wireframe sphere, generated (subdivided icosahedron, depth-shaded edges).
- Art: SVG masks in `mods/prts` (line-art icons, grain, stripes, dots, node circles), all drawn for this layout. No game assets. The designer's HOME marks are `stripes-*.svg`, `current-tag.svg`, `tick-line.svg`, `tick-lines.svg` (masks, tinted by `text_color`). HOME tile faces are `paint_path` quads (`globalThis.window.paint_path`; the `window` import from `herdr` shadows it), warped by `warp()` in `mods/prts/main.js`; one tile table of (x, y, w, h) gives both position and shape.
- `themes/prts.json`: dark panels, One Dark ANSI colors, accent `#4fc3f7`.
- `mods/prts-files` is the shipped `files` mod with only the file click changed. `mods/prts/editor.js` (copied into `mods/prts-files`, mods cannot import across folders), `editor.sh` and `editor.lua` run the editor: a core terminal named `prts-editor` started with `hc run --bg --no-parent`, a host script that restarts nvim inside it, and the layout `editor` block `{ "terminal": "prts-editor" }` resolved by name.

## Watch out

- MISSION ACCOMPLISHED uses Avenir Next (macOS); set `HEAVY` elsewhere.
- Titles use Hiragino Sans W8, a macOS system font. On other systems set `ZH` at the top of `mods/prts/main.js` to an installed heavy CJK face, or titles fall back.
- Herdr shows only the first frame of animated images, and video is not supported as a background. Put a still at `backgrounds/prts-operator.jpg` (16:10, 2400x1500 or larger, subject left of centre; the right 27% sits under the tiles). Without it the gradient shows.
- Herdr caches a background by path while it runs: after adding or replacing the file, restart Herdr or rename the file and the path.
- 幹員 / 任務 set the shared `agents.sort`, which the shipped `agents` mod also reads.
- `label.js` is duplicated in both list mods because mods cannot import across folders.
- If you install by symlinking the mod folders, Herdr does not hot-reload them: switch layouts (or restart) after editing.
- HOME is scaled by `min(width/1512, height/982)` (clamped 0.5 to 1.4), right cluster anchored to the right edge, left cluster to the left edge. Very narrow windows overlap the two clusters. Titles use AaXingGui when `fonts()` lists it, else Hiragino Sans W8; the gradient fill of the designer's titles is approximated with flat `#3c3c3c`. `paint_path` is not clipped by the element and is not part of hit testing: a tile's click and hover area is its padded bounding box.
- Needs nvim 0.9 or newer on PATH (`--listen`, `--remote-expr`, Lua), and `hc` on the mod's PATH. nvim's socket is `/tmp/prts-ed-<uid>.sock`, with a fifo beside it.
- The layout is installed as a copy (`install.sh`; mods are copied too, `--link` symlinks them). Do not symlink `layouts/prts.json`: Herdr writes the layout file when it deletes a block whose terminal ended, and through a symlink that would edit the repo. After changing the repo's layout, rerun `install.sh`.
- If the `editor` block is deleted anyway (`hc kill prts-editor`, core restart), the `prts` mod puts it back with `layout.set` once per app run, and only when `layouts/prts.json` is not a symlink (otherwise it asks you to run `install.sh`). `layout.set` also drops your saved drawer and tab-bar sizes.
- A block only attaches to its terminal when the layout loads. The first file opened after the host was (re)started reloads the layout once (switch to `main` and back, about 4 seconds), then shows and focuses the band.

## Done when

- `herdr-app check` passes for `mods/prts`, `mods/prts-spaces`, `mods/prts-agents`, `mods/prts-toast`, `mods/prts-tabs`.
- `herdr-app do prts.toast` shows a 行動完成 card sliding in at the bottom right.
- `herdr-app do layout.switch '{"name":"prts"}'` shows the TERMINAL screen with a working terminal.
- `cmd-.` flips to HOME and back; the tiles show real counts of spaces, agents and terminals, tilted as quads (right cluster rising to the right, left cluster rising to the right from the other side).
- `cmd-;` opens the node map; clicking 編隊 opens the spaces drawer with a blue ring on its node.
- `herdr-app do prts.boot` and `herdr-app do prts.mission` show the splash and the banner, and typing in the terminal still works while they are up.
- An agent that reports `blocked` makes the diamonds blink and the floating card appear.
- The TERMINAL screen shows square slab tabs (selected one paper-white), the `作戰終端 //` strip with corner brackets, and a dimmed wallpaper; a blocked agent's tab diamond blinks orange.
- Clicking a file opens it in the editor band; `--remote-expr 'expand("%:p")'` returns that file. Another space opens its own tabpage, `:qa` hides the band, and closing a tab never kills nvim.
