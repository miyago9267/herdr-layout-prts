# PRTS layout: HOME and TERMINAL screens

One layout, two screens. `layouts/prts.json` has two sibling nodes under `art`: `home` (tiles over the wallpaper, hidden at launch)
and `term` (96px nav band + terminal filling the rest). A switch is `layout.show` on one and `layout.hide` on the other,
so terminals and mod copies stay alive; the switch is instant (node show/hide is not animatable, only per-element loops are).
Launch screen = TERMINAL (file default). `shared.json`/`.state` may remember a left-open drawer or panel, not the screen.

Keys (`keys.json`, section `layout:prts`, so other layouts are untouched): `cmd-.` = `prts.toggle`.
Other mod commands usable as `prts.<name>` or `herdr-app do prts.<name>`: `home`, `term`, `squads`, `roster`, `missions`, `base`.

HOME tile -> TERMINAL screen with: 終端 = just the terminal, 編隊 = spaces drawer, 幹員 = agents drawer (grouped), 調度 / 待處理 / 任務 = agents drawer (priority sort), VOICE / BREAKING NEWS = TERMINAL focused on that agent, 好友 = spaces drawer, 檔案 = Files drawer,
基建 = Files drawer + Changes panel, 倉庫 = terminal picker. The drawer (`drawer` node, 340px, left of the terminal; spaces / agents / Files) and the right panel (`panel`, Changes, the one the tab bar drives)
are hidden by default. Nav nodes toggle the same things; the blue node = what is open. Back arrow closes the open drawer/panel, else goes HOME.
Note: 幹員 / 任務 set the shared `agents.sort` (grouped / priority), which the shipped `agents` mod reads too.
Floating `lastop` ("前往上一次作戰") appears bottom-right only while another agent is blocked or done; click focuses it.
HOME VOICE card = the most urgent agent (blocked > done > working > idle, newest first): space name + terminal title; dim when no agent exists.
HOME BREAKING NEWS card = the newest agent (by `seq`) that is done or blocked: space name and title; a dim line when there is none.
HOME geometry: one stage block; each cluster has one projective map (`PERSP`, `mapPt`, `jac` at the top of `main.js`, horizon y=470 of the 1512x982 design frame). Tile faces are `paint_path` quads; text, numbers, stripes, icons and badges are one static SVG per tile plus one small SVG per changing field (names; numbers one file per character slot) projected by the map's local affine, written to `<app home>/cache/prts/<hash>.svg` and shown with `image()` (files no tile references are deleted; the folder is cleared on init).

Switch: `herdr-app do layout.switch '{"name":"prts"}'` (ctrl-shift-l cycles). Back: `... '{"name":"main"}'`.

Parts: `mods/prts` (roles top, menu, footer, nav, lastop; paint_path tile faces, SVG masks in the same folder, AaXingGui or Hiragino Sans W8 for titles), `mods/prts-spaces` (編隊 list) and
`mods/prts-agents` (幹員 / 任務 list), both opened as dialogs from the tiles. Their `label.js` is
duplicated because mods cannot import across folders. Texture and motion are native
`.loop` only (halftone dots, particles, status-dot breathing); the only timer is the clock, once a minute.

## Background art

`layouts/prts.json`, node `art`: `"background": { "image": "backgrounds/prts-operator.jpg", "fit": "cover" }`.
The root keeps a dark gradient under it, so a missing file shows the gradient and nothing breaks.

Measured in this app (layout background and `image()` in a mod, 3-frame test files):

| Format | Result |
|---|---|
| GIF, animated WebP | loads, shows the first frame only, never advances |
| MP4, WebM | not loaded (no background, no error) |
| PNG, JPEG, static WebP | fine |

So nothing animates as a background. The art is a still; all motion comes from the panels.
Animated files are still accepted (frame 1 is shown), but a 200-frame 1920x1200 WebP is 30+ MB for
one frame, so extract a still. Recommended: 16:10, at least 2400x1500 (the window is 3360x2100 physical
at full screen; `cover` crops the overflow). Keep the figure left of centre and the right 27% quiet,
that is where the tile menu sits.

```sh
# first frame of a clip (mp4, webm, animated webp/gif) as a 16:10 still
ffmpeg -i clip.mp4 -frames:v 1 -vf "scale=2400:1500:force_original_aspect_ratio=increase,crop=2400:1500" backgrounds/prts-operator.png
```

Caveat: the app caches a background image by path for as long as it runs, including a failed load.
After first adding the file, or replacing a file under the same name, restart Herdr, or give the file a
new name and change that one line (a new path loads at once).

## What the numbers are

The API exposes no context usage or token counts, so nothing is mapped to them.
- 終端 big number = working agents; 運行/n = all agents; 當前 = the active tab (dot/label = that tab's agent status); click enters the terminal.
- 調度 / 待處理 = agents blocked (等待) and done (完成); red 需介入 badge shows when something is blocked.
- 倉庫 = number of core terminals. Orange diamonds blink on 編隊/幹員/待處理 when an agent is blocked or done. 基建 badge = tabs in the active space. 任務 grid lights one cell per working agent.
- 編隊 = number of spaces, click opens the list. 幹員 = number of agents, click opens the list.
- 基建 = git branch of the active tab's terminal (`-` when it is not in a repo), click opens Files.
- 任務 = agents currently working, click opens the agent list.
- Yellow appears only for a blocked agent ("needs you"); everything else is white, gray and ice blue.

## Editor band

`editor.js`, `editor.sh`, `editor.lua` drive the `editor` block of the layout (one nvim, a tabpage per space).

- `prts.editor` shows or hides the band; `prts.focus` moves focus between the editor and the terminal below; `prts.close` is `cmd-w` (closes the editor buffer when the editor has focus, else `tab.close`); `prts.open` opens the path in `/tmp/prts-open-<uid>.open`.
- Keys in `keys.json`: `cmd-shift-e`, `cmd-e`, `cmd-w`.
- The terminal is `hc run --bg --no-parent --name prts-editor`; `editor.sh` keeps it alive, because Herdr removes a layout block whose terminal exits.
- `mods/prts-files/editor.js` must stay an identical copy of `editor.js` (mods cannot import across folders).
