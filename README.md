# PRTS layout for Herdr

A two-screen [Herdr](https://herdr.dev) layout inspired by the operator terminal UI of a tactical mobile game: a HOME screen of flat frosted tiles, and a TERMINAL screen with one large translucent terminal and a drop-down node map.

![HOME](preview.png)

| TERMINAL | Node map (`cmd-;`) |
|---|---|
| ![TERMINAL](screenshots/terminal.png) | ![Node map](screenshots/node-map.png) |

Also: a "connecting to the Terra neural network" splash at launch, and a 行動結束 / MISSION ACCOMPLISHED banner when an agent finishes while you are away (`herdr-app do prts.mission` to preview). Every notification uses the same card as the bottom-right "前往上一次作戰" popup and slides in from the right (`herdr-app do prts.toast` to preview).

## Install

```sh
git clone https://github.com/miyago9267/herdr-layout-prts
cd herdr-layout-prts
./install.sh            # copies the layout, theme and mods into ~/.config/herdr-app
./install.sh --link     # same, but symlinks the mods (development)
herdr-app do layout.switch '{"name":"prts"}'
```

After changing the repo's `layouts/prts.json`, run `install.sh` again and switch layout away and back.

Manual alternative:

```sh
cp layouts/prts.json layouts/prts.svg ~/.config/herdr-app/layouts/
cp themes/prts.json ~/.config/herdr-app/themes/
cp -R mods/prts mods/prts-spaces mods/prts-agents mods/prts-toast mods/prts-tabs mods/prts-files ~/.config/herdr-app/mods/
```

Then merge `keys.json` into `~/.config/herdr-app/keys.json` (it adds a `layout:prts` section: `cmd-.` toggles HOME / TERMINAL, `cmd-;` opens the node map, `cmd-shift-e` shows the editor band, `cmd-e` moves focus between editor and terminal, `cmd-w` closes the editor buffer when the editor has focus).

Optional: put your own emblem at `~/.config/herdr-app/backgrounds/prts-emblem.png` (square-ish, transparent PNG, about 8:7) to replace the bundled one on the splash and the banner.

Optional: put your own wallpaper at `~/.config/herdr-app/backgrounds/prts-operator.jpg` (16:10, subject on the left). Without it a dark gradient shows.

What the mods touch: `prts-spaces` (copied from Herdr's `spaces`) runs `git status` / `git rev-parse` in each space's folder, watches the repo folder for changes, and calls `hc machine ls` for the machine list. `prts` and `prts-files` start `nvim` (via a core terminal named `prts-editor`) and create a socket and a fifo in `/tmp` (`prts-ed-<uid>.sock`, `.fifo`). Nothing makes network requests.

## Notes

- Made for macOS (titles use the system font Hiragino Sans W8). See [RECIPE.md](RECIPE.md) for how it is built and what to change elsewhere.
- `mods/prts-spaces`, `mods/prts-agents` and `mods/prts-files` are modified copies of Herdr's shipped `spaces`, `agents` and `files` mods (Apache-2.0).
- Fan-made and unofficial. Not affiliated with or endorsed by Hypergryph or Yostar. No game art, logos or fonts are included.

## License

Apache-2.0
