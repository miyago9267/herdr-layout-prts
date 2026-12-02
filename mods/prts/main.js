// PRTS, two screens in one layout (layouts/prts.json): HOME (tiles over the wallpaper) and TERMINAL (slim top bar + big terminal, node map in a popup).
// One mod, roles picked by props.role:
//   top     HOME 40px transparent window-drag strip (also hosts the key-command listener)
//   menu    HOME stage: drifting particles, the date line, and every tile as a warped quad (終端 / 編隊 / 幹員 / 調度 / 待處理 / 任務 / 基建 / 倉庫,
//           plus the left cards VOICE / BREAKING NEWS / 好友 / 檔案); projective map per cluster, paint_path faces, SVG layers (text, icons, line art) projected by the map
//   footer  HOME dim caption line
//   nav     TERMINAL 48px top bar: back / house buttons, search / settings; house (or cmd-;) opens navpop
//   navpop  overlay popup under the bar: node map (首頁 編隊 幹員 終端 基建 任務) + 前往上一次作戰 slab at the bottom right
//   lastop  TERMINAL floating card "前往上一次作戰": only while another agent is blocked or done
// A screen switch shows one layout node and hides the other (nodes `home` / `term`), so terminals and mod copies stay alive.
// Hard corners, flat fills; depth is an offset translucent quad under each tile, and a hovered tile slides 4px left.
// Line art, stripes and badge shapes are SVG masks in this folder; the HOME title face is AaXingGui when installed, else Hiragino Sans W8.

import { View, div, svg, image, PathBuilder } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import * as fs from "fs/promises";
import { missionView, curtainView } from "./overlays.js";
import { appHome, spaces, agents, panes, terminals, theme, fonts, run, layout, shared, setShared, nextCommand, props, openOverlay, closeOverlay, notify } from "herdr";
import * as editor from "./editor.js";

const MONO = "Geist Mono";
const HEAVY = "Avenir Next"; // macOS system face; heavy Latin for MISSION ACCOMPLISHED
const NUM = "Geist";
const ZH = "Hiragino Sans W8"; // heavy installed CJK face with full Traditional coverage (macOS system font)
const WHITE = "#f4f7fa";
const INK = "#14171b";
const PAPER = "#ecebe7f0";
const PAPER_HOVER = "#f6f5f1f6";
const LINE_ART = "#b2b7be";
const TAN = "#b88a50f2";
const TAN_HOVER = "#c79a5df5";
const GREEN = "#86b22d";
const RED = "#e2292e";
const ORANGE = "#f0801f";
const GOLD = "#d4b06a";
const ACCENT = "#4fc3f7";
const FRAME_W = 1512, FRAME_H = 982; // the designer's HOME frame; every HOME number is in these px
const HDR = 40, FOOT = 20; // header (window drag) and footer rows around the stage
// HOME perspective: each cluster is a plane turned about a vertical axis, so one projective map moves x and y together:
//   u = x - x0, den = 1 + q*u;  X = x0 + (1 + q*span)*u/den;  Y = YH + (y - YH)*s0/den.
// Vertical edges stay vertical, the near side is wider and taller. The cluster's outer x stays put (X(x0 + span) = x0 + span).
// R (right cluster): near side on the right, so den shrinks with x (q < 0). L (left cluster): near side on the left (q > 0).
// Fitted on ref7: R height ratio near/far ~1.3-1.45, X-step ratio ~1.5-1.6; L height ratio ~0.85-0.89 (see RECIPE.md).
const YH = 470;
const PERSP = { R: { x0: 844, q: -0.00035, span: 668, s0: 0.93 }, L: { x0: 43, q: 0.00038, span: 450, s0: 1.171 } };
const mapPt = (g, x, y) => {
  const p = PERSP[g], u = x - p.x0, den = 1 + p.q * u;
  return [p.x0 + (1 + p.q * p.span) * u / den, YH + (y - YH) * p.s0 / den];
};
// Jacobian at (x, y): [dX/dx, dY/dx, dY/dy] (dX/dy is 0)
const jac = (g, x, y) => {
  const p = PERSP[g], den = 1 + p.q * (x - p.x0);
  return [(1 + p.q * p.span) / (den * den), -(y - YH) * p.s0 * p.q / (den * den), p.s0 / den];
};
// SVG layers: per tile one static layer plus one small SVG per changing field (dyn text, per-character numeric slots, pulses), named by
// content hash, written under <app home>/cache/prts and drawn with image(). Files no tile references any more are deleted.
// resvg only sees system fonts, so the SVG face names differ from the gpui ones (Geist -> Avenir Next, Geist Mono / Kode Mono -> Menlo).
const n2 = (v) => Math.round(v * 100) / 100;
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const hash = (s) => {
  let a = 0x811c9dc5, b = 0x1b873593;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b + c, 2246822519) ^ (b >>> 13); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
};
const WEIGHT = { font_semibold: 600, font_bold: 700, font_extrabold: 800, font_black: 900 };
const face = (font, weight) => {
  const w = WEIGHT[weight];
  if (font === ZH) return `font-family="Hiragino Sans" font-weight="${w ?? 800}"`;
  if (font === "AaXingGui") return 'font-family="AaXingGui, Hiragino Sans" font-weight="800"';
  if (font === NUM) return `font-family="Avenir Next" font-weight="${w ?? 800}"`;
  return `font-family="Menlo" font-weight="${w >= 600 ? 700 : 400}"`;
};
// no clip in SVG text: cut the string by estimated advance width instead
const clip = (str, size, maxW, font) => {
  let w = 0, out = "";
  for (const c of str) {
    const cw = c.codePointAt(0) > 0x2e7f ? size : size * (font === NUM ? 0.62 : 0.6);
    if (w + cw > maxW) return out.slice(0, -1) + "…";
    w += cw; out += c;
  }
  return out;
};
const ICON_FILES = ["current-tag", "tick-line", "tick-lines", "icon-cell", "diamond", "clock", "stripes-squads", "stripes-missions", "stripes-base"];
const ICONS = {};
const written = new Set(), inflight = new Set();
let iconsReady = false;
let headCache;
const headFont = () => (headCache ??= fonts().includes("AaXingGui") ? "AaXingGui" : ZH);
// advance width per em of the digit glyphs (tabular in every face; measured with CoreText), for the per-character slots
const advance = (font, weight) => font === ZH ? 0.773 : font === "AaXingGui" ? 0.556 : font === NUM ? ((WEIGHT[weight] ?? 800) >= 800 ? 0.7 : 0.646) : 0.602;
const pad = (n) => String(n).padStart(2, "0");

const PARTICLES = [
  [0.08, 0.7, 26000, 150, 5200], [0.21, 0.35, 31000, 110, 6100], [0.37, 0.85, 23000, 170, 4700],
  [0.52, 0.5, 34000, 130, 7000], [0.66, 0.78, 28000, 160, 5600], [0.8, 0.3, 36000, 100, 6600],
  [0.92, 0.62, 25000, 140, 5000],
];

const STATUS = {
  working: { label: "WORKING", period: 1400 },
  blocked: { label: "NEEDS YOU", period: 900 },
  done: { label: "DONE", period: 3200 },
  idle: { label: "STANDBY", period: 4200 },
};
const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };

function find(node, id) {
  if (node?.id === id) return node;
  for (const c of node?.children ?? []) { const f = find(c, id); if (f) return f; }
  return null;
}

function activeTab() {
  const s = spaces().find((x) => x.active);
  return { space: s, tab: s?.tabs.find((x) => x.active) };
}

function startHere() {
  const { tab } = activeTab();
  const pane = panes().find((p) => p.tab === tab?.id && p.terminal);
  if (pane) run("pane.focus", { pane: pane.pane });
}

// ---- screens -------------------------------------------------------------------------------------------------------

const isHome = () => !find(layout(), "home")?.hidden;

function go(to) {
  curtain();
  if (to === "home") { run("layout.show", { id: "home" }); run("layout.hide", { id: "term" }); return; }
  run("layout.show", { id: "term" }); run("layout.hide", { id: "home" });
  startHere();
}

// The key command can reach the HOME and the TERMINAL copy at once during a switch: act once.
function toggle() {
  const now = Date.now();
  if (now - (globalThis.__prtsAt ?? 0) < 300) return;
  globalThis.__prtsAt = now;
  go(isHome() ? "term" : "home");
}

// Left drawer (spaces / agents lists / Files). Same node + same view again closes it.
function drawerTo(child, sort) {
  const d = find(layout(), "drawer"), b = find(layout(), "drawer-body");
  if (d && !d.hidden && b?.active === child && (!sort || shared("agents.sort") === sort)) { run("layout.hide", { id: "drawer" }); return; }
  if (sort) setShared("agents.sort", sort);
  run("layout.select", { stack: "drawer-body", child });
  run("layout.show", { id: "drawer" });
}

function closeSide() {
  const d = find(layout(), "drawer"), p = find(layout(), "panel");
  if (d && !d.hidden) run("layout.hide", { id: "drawer" });
  if (p && !p.hidden) run("layout.hide", { id: "panel" });
}

// From HOME: enter the TERMINAL screen with a list or panel already open.
const enter = (fn) => () => { go("term"); if (fn) fn(); };
const ROSTER = () => drawerTo("d-agents", "grouped");
const MISSIONS = () => drawerTo("d-agents", "priority");
const SQUADS = () => drawerTo("d-spaces");
// 基建 opens Files (left) and Changes (right) together; one state, so it never flips just one side.
function baseOn() {
  const d = find(layout(), "drawer"), db = find(layout(), "drawer-body"), p = find(layout(), "panel"), pb = find(layout(), "panel-body");
  return Boolean(d && !d.hidden && db?.active === "d-files" && p && !p.hidden && pb?.active === "changes");
}
const BASE = () => {
  if (baseOn()) { run("layout.hide", { id: "drawer" }); run("layout.hide", { id: "panel" }); return; }
  run("layout.select", { stack: "drawer-body", child: "d-files" });
  run("layout.show", { id: "drawer" });
  run("layout.select", { stack: "panel-body", child: "changes" });
  run("layout.show", { id: "panel" });
};
const DEPOT = () => run("mod.open", { name: "picker" });

// TERMINAL node-map popup: an overlay opened by the house button / prts.nav, closed by Esc, a click outside, or a node.
const BAR = 48;
const NAV_H = 300, NAV_LINE = 152, NODE_W = 150;
// Closing is animated: the popup sees __prtsNavOut, fades and slides up, then closes itself (Esc closes at once).
function closeNav() {
  const id = globalThis.__prtsNav;
  globalThis.__prtsNav = null;
  if (id) globalThis.__prtsNavOut = id;
}
// Screen switches can't animate layout nodes, so a brief transition card (overlays.js) covers the jump.
function curtain() {
  openOverlay({ mod: "prts", kind: "window", frame: "none", width: 1, height: 1, at: { x: 0, y: 0 }, props: { role: "curtain" } });
}
function toggleNav() {
  const now = Date.now();
  if (now - (globalThis.__prtsNavAt ?? 0) < 300) return;
  globalThis.__prtsNavAt = now;
  if (globalThis.__prtsNav) { closeNav(); return; }
  globalThis.__prtsNav = openOverlay({ mod: "prts", kind: "popup", frame: "none", width: 1, height: NAV_H, at: { x: 0, y: BAR }, props: { role: "navpop" } });
}

// Boot splash ("connecting to the Terra neural network") and the MISSION ACCOMPLISHED banner.
// Both are `window` overlays: no dimming and they never take the keyboard, so typing goes on underneath.
const MISSION_H = 320, BAND_H = 180;
const BOOT_MS = 5300;
const TIPS = ["提示：cmd-; 開啟關卡介面，cmd-. 切換首頁與終端", "提示：幹員回報完成時，會顯示任務完成", "提示：點擊「前往上一次作戰」直接跳到需要你的幹員"];
const EMBLEM_FILE = "backgrounds/prts-emblem.png";
function openBoot() {
  globalThis.__prtsBooted = true;
  openOverlay({ mod: "prts", kind: "window", frame: "none", width: 1, height: 1, at: { x: 0, y: 0 }, props: { role: "boot" } });
}
function openMission(a) {
  const old = globalThis.__prtsMission;
  if (old) { try { closeOverlay(old); } catch (_e) { /* already closed */ } }
  globalThis.__prtsMission = openOverlay({ mod: "prts", kind: "window", frame: "none", width: 1, height: 1,
    at: { x: 0, y: 0 }, props: { role: "mission", pane: a.pane, space: a.space_name || a.tab_name || "-", title: a.title || "" } });
}
// Fires the banner when an agent turns "done" (finished while you weren't looking). Called from render;
// the status map lives on globalThis so the HOME and TERMINAL copies share it and fire once.
function watchDone() {
  const prev = globalThis.__prtsSeen;
  const now = {};
  let hit = null;
  for (const a of agents()) {
    now[a.address] = a.status;
    if (prev && a.status === "done" && prev[a.address] && prev[a.address] !== "done" && !hit) hit = a;
  }
  globalThis.__prtsSeen = now;
  if (hit) openMission(hit);
}

// Key commands ("prts.<name>" in keys.json): editor, focus, close, open (path in /tmp/prts-open-<uid>), toggle, nav, home, term, squads, roster, missions, base, boot, mission (demo), toast (demo).
function command(c) {
  const jump = { squads: SQUADS, roster: ROSTER, missions: MISSIONS, base: BASE };
  if (c === "toggle") toggle();
  else if (c === "nav") toggleNav();
  else if (c === "boot") openBoot();
  else if (c === "toast") notify({ title: "PRTS 通知預覽", body: "所有通知都會用這張卡片顯示", level: "success" });
  else if (c === "mission") openMission({ pane: null, space_name: "DEMO", title: "mission accomplished preview" });
  else if (c === "editor") editor.toggle();
  else if (c === "close") editor.closeKey();
  else if (c === "focus") editor.swapFocus();
  else if (c === "open") editor.openTest();
  else if (c === "home" || c === "term") go(c);
  else if (jump[c]) enter(jump[c])();
}

// Most urgent agent first, newest among equals.
function topAgent(list, skipFocused = false) {
  return [...list].filter((a) => !(skipFocused && a.focused))
    .sort((x, y) => (RANK[y.status] ?? 0) - (RANK[x.status] ?? 0) || y.seq - x.seq)[0];
}

const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim();

// ---- pieces --------------------------------------------------------------------------------------------------------

// Heavy CJK title with the letter spacing pulled in: one fixed, narrower box per character.
function title(text, size, color, step = 0.9) {
  return h_flex().flex_none().children([...text].map((c) =>
    div().flex_none().w(Math.round(size * step)).h(Math.round(size * 1.12)).font_family(ZH).text_size(size).text_color(color).child(c)));
}

function diamond(show, right, top) {
  if (!show) return null;
  return div().absolute().right(right).top(top).size(18)
    .child(svg("mods/prts/diamond.svg").size(18).text_color(ORANGE).loop("opacity", { from: 0.5, to: 1, period: 1500 }));
}

export default class Prts extends View {
  init(_p, cx) {
    const role = props()?.role;
    this.now = new Date();
    this.size = { width: 900, height: 400 };
    if (role === "curtain") {
      this.phase = 0;
      this.tip = TIPS[Math.floor(Math.random() * TIPS.length)];
      cx.spawn(async (cx) => { try { await fs.stat(`${appHome()}/${EMBLEM_FILE}`); globalThis.__prtsEmblem = true; cx.notify(); } catch (_e) { /* no local emblem */ } });
      cx.timer.after(30, (cx) => { this.phase = 1; cx.notify(); });
      cx.timer.after(500, (cx) => { this.phase = 2; cx.notify(); });
      cx.timer.after(800, () => { try { closeOverlay(props().overlay); } catch (_e) { /* gone */ } });
      return;
    }
    if (role === "navpop") {
      this.phase = 0;
      cx.timer.after(20, (cx) => { this.phase = 1; cx.notify(); });
      cx.timer.every(40, (cx) => {
        const id = props().overlay;
        if (this.phase !== 2 && globalThis.__prtsNavOut === id) {
          this.phase = 2;
          cx.notify();
          cx.timer.after(200, () => { globalThis.__prtsNavOut = null; try { closeOverlay(id); } catch (_e) { /* gone */ } });
        }
      });
      return;
    }
    if (role === "boot" || role === "mission") {
      const close = role === "boot" ? BOOT_MS : 4400;
      this.phase = 0;
      this.pct = 0;
      this.scene = 1;
      this.tip = TIPS[Math.floor(Math.random() * TIPS.length)];
      cx.spawn(async (cx) => { try { await fs.stat(`${appHome()}/${EMBLEM_FILE}`); globalThis.__prtsEmblem = true; cx.notify(); } catch (_e) { /* no local emblem */ } });
      cx.timer.after(40, (cx) => { this.phase = 1; cx.notify(); });
      if (role === "boot") {
        cx.timer.every(90, (cx) => { if (this.pct < 100) { this.pct = Math.min(100, this.pct + 3); cx.notify(); } });
        cx.timer.after(3300, (cx) => { this.scene = 2; cx.notify(); });
      }
      cx.timer.after(close - 500, (cx) => { this.phase = 2; cx.notify(); });
      cx.timer.after(close, () => this.dismiss());
      return;
    }
    if (role === "menu") {
      cx.spawn(async (cx) => {
        const dir = `${appHome()}/cache/prts`;
        try {
          await fs.mkdir(dir, { recursive: true });
          for (const n of await fs.readdir(dir)) await fs.unlink(`${dir}/${n}`);
          for (const n of ICON_FILES) {
            const txt = await fs.readFile(`${appHome()}/mods/prts/${n}.svg`, "utf8");
            const m = /<svg[^>]*viewBox="([\d.\s-]+)"[^>]*>([\s\S]*)<\/svg>/.exec(txt);
            const [, , vw, vh] = m[1].trim().split(/\s+/).map(Number);
            ICONS[n] = { vw, vh, body: m[2], none: /<svg[^>]*fill="none"/.test(txt) };
          }
          iconsReady = true;
        } catch (_e) { /* no cache dir: HOME keeps its plain faces */ }
        cx.notify();
      });
    }
    if (role === "nav" && !globalThis.__prtsBooted) openBoot();
    cx.timer.every(60000, (cx) => { this.now = new Date(); cx.notify(); });
    // One listener per screen: the HOME strip and the TERMINAL nav band take the toggle key.
    if (role === "nav") cx.timer.every(500, () => editor.tick());
    if (role === "top" || role === "nav") {
      cx.spawn(async (cx) => {
        for (;;) { const c = await nextCommand(); command(c); cx.notify(); }
      });
    }
  }

  // ---- HOME ----------------------------------------------------------------------------------------------------------
  // One stage block. Every tile is a plate(): a 1512x982-frame rectangle (x, y, w, h) projected by mapPt(). The face is a paint_path quad;
  // text, icons and line art go into an SVG layer with the map's local affine at each item's centre.

  top() {
    return div().size_full();
  }

  particles(t) {
    const { width, height } = this.size;
    return div().absolute().left(0).top(0).size_full().overflow_hidden()
      .children(PARTICLES.map(([x, y, drift, rise, glow], i) =>
        div().absolute().left(Math.round(x * width)).top(Math.round(y * height)).size(6)
          .loop("top", { from: Math.round(y * height), to: Math.round(y * height) - rise, period: drift, easing: "linear" })
          .child(svg("mods/prts/particle.svg").size(6).text_color(i % 3 === 0 ? "#ffffffaa" : t.accent + "99")
            .loop("opacity", { from: 0.08, to: 0.7, period: glow }))));
  }

  plate(g, x, y, w, h) {
    const { W, f } = this.view;
    const cs = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([a, b]) => mapPt(g, a, b));
    const minX = Math.min(...cs.map((c) => c[0])), maxX = Math.max(...cs.map((c) => c[0]));
    const minY = Math.min(...cs.map((c) => c[1])), maxY = Math.max(...cs.map((c) => c[1]));
    const M = 36, ox = minX - M, oy = minY - M, bw = maxX - minX + 2 * M, bh = maxY - minY + 2 * M;
    const rel = (px, py) => { const [X, Y] = mapPt(g, px, py); return [X - ox, Y - oy]; };
    const newC = (loop) => ({ items: [], x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, loop });
    const P = { f, out: newC(), fields: [], lives: [], cur: null, hit: { l: (minX - ox) * f, t: (minY - oy) * f, w: (maxX - minX) * f, h: (maxY - minY) * f } };
    P.cur = P.out;
    P.frame = (el) => el.absolute().left(g === "R" ? W - (FRAME_W - ox) * f : ox * f).top(oy * f - HDR).w(bw * f).h(bh * f);
    // filled quad of a sub-rectangle (tile-local design units), painted as a vector path (hover colour changes are free)
    P.poly = (lx, ly, pw, ph, color) => {
      const b = PathBuilder.fill();
      [[lx, ly], [lx + pw, ly], [lx + pw, ly + ph], [lx, ly + ph]].forEach(([a, c], i) => {
        const [px, py] = rel(x + a, y + c);
        if (i) b.line_to(px * f, py * f); else b.move_to(px * f, py * f);
      });
      return globalThis.window.paint_path(b.close().build(), color).absolute().left(0).top(0).size_full();
    };
    // Items go to the tile's static layer, or (dyn) to a field of their own whose SVG only wraps the item's projected box.
    // Fields draw after the static layer, in emission order, so anything that must sit above a dyn item is dyn too.
    P.emit = (s, pts, dyn) => {
      let c = P.cur;
      if (dyn && c === P.out) { c = newC(); P.fields.push(c); }
      c.items.push(s);
      for (const [px, py] of pts) { c.x0 = Math.min(c.x0, px); c.y0 = Math.min(c.y0, py); c.x1 = Math.max(c.x1, px); c.y1 = Math.max(c.y1, py); }
    };
    const boxPts = (lx, ly, bw2, bh2) => [[lx, ly], [lx + bw2, ly], [lx, ly + bh2], [lx + bw2, ly + bh2]].map(([a, c]) => rel(x + a, y + c));
    // exact quad inside the SVG layer
    P.q = (lx, ly, pw, ph, fill, extra = "", dyn = false) => {
      const pts = [[lx, ly], [lx + pw, ly], [lx + pw, ly + ph], [lx, ly + ph]].map(([a, c]) => rel(x + a, y + c));
      P.emit(`<polygon points="${pts.map((p) => p.map(n2).join(",")).join(" ")}" fill="${fill}" ${extra}/>`, pts, dyn);
    };
    // local affine (Jacobian of the map) around the centre of a tile-local box, children drawn in plane units relative to that centre
    const local = (lx, ly, bw2, bh2, inner, dyn) => {
      const cx = x + lx + bw2 / 2, cy = y + ly + bh2 / 2;
      const [a, b, d] = jac(g, cx, cy);
      const [X, Y] = rel(cx, cy);
      P.emit(`<g transform="matrix(${n2(a)} ${n2(b)} 0 ${n2(d)} ${n2(X)} ${n2(Y)})">${inner(-bw2 / 2, -bh2 / 2)}</g>`, boxPts(lx, ly, bw2, bh2), dyn);
    };
    // text in a level box (lx, ly, bw2, bh2): vertically centred, projected by the local affine.
    // slots: numeric field, one field per character in fixed slots (right-aligned from the end when `end`), so only slots x charset files exist.
    P.t = (lx, ly, bw2, bh2, str, o) => {
      const { size, color, font = ZH, end = false, mid = false, weight, grad = false, dyn = false, slots = 0 } = o;
      if (str === "" || str == null) return;
      if (slots) {
        const adv = size * advance(font, weight), cs = [...String(str)];
        cs.forEach((ch, i) => {
          const k = end ? cs.length - 1 - i : i;
          if (ch !== " " && k < slots) P.t(end ? lx + bw2 - (k + 1) * adv : lx + k * adv, ly, adv, bh2, ch, { ...o, slots: 0, end: false, mid: true, dyn: true });
        });
        return;
      }
      const s = clip(String(str), size, bw2, font);
      const ax = end ? bw2 : mid ? bw2 / 2 : 0;
      const anchor = end ? ' text-anchor="end"' : mid ? ' text-anchor="middle"' : "";
      local(lx, ly, bw2, bh2, (ox2, oy2) =>
        `<text x="${n2(ox2 + ax)}" y="${n2(oy2 + bh2 / 2 + size * 0.35)}" font-size="${size}" ${face(font, weight)} fill="${grad ? "url(#tg)" : color}"${anchor}>${esc(s)}</text>`, dyn);
    };
    P.shadow = (lx, ly, bw2, bh2, str, o, off) => { P.t(lx + off, ly + off, bw2, bh2, str, { ...o, color: "#00000080", grad: false }); P.t(lx, ly, bw2, bh2, str, o); };
    // inlined line-art icon (mods/prts/<file>.svg) recoloured to tint
    P.i = (file, lx, ly, iw, ih, tint, dyn = false) => {
      const ic = ICONS[file];
      if (!ic) return;
      local(lx, ly, iw, ih, (ox2, oy2) => `<g transform="translate(${n2(ox2)} ${n2(oy2)}) scale(${n2(iw / ic.vw)} ${n2(ih / ic.vh)})"${ic.none ? ' fill="none"' : ""}>${ic.body.replaceAll("#fff", tint)}</g>`, dyn);
    };
    // everything drawn inside fn goes to its own SVG layer that pulses
    P.live = (loop, fn) => { const prev = P.cur; P.cur = newC(loop); fn(); P.lives.push(P.cur); P.cur = prev; };
    P.pip = (lx, ly, tint) => P.live({ from: 0.5, to: 1, period: 1500 }, () => P.i("diamond", lx, ly, 18, 18, tint));
    // one layer = one SVG file named by content hash, written on demand and drawn once it exists.
    // The static layer spans the tile; a field or pulse layer only spans its own items (+4 units).
    P.layers = () => {
      const mk = (c, full) => {
        if (!c.items.length) return null;
        let l = 0, t = 0, w = bw, h = bh, body = c.items.join("");
        if (!full) {
          l = Math.floor(c.x0 - 4); t = Math.floor(c.y0 - 4); w = Math.ceil(c.x1 + 4) - l; h = Math.ceil(c.y1 + 4) - t;
          body = `<g transform="translate(${-l} ${-t})">${body}</g>`;
        }
        const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="${n2(w)}" height="${n2(h)}" viewBox="0 0 ${n2(w)} ${n2(h)}"><defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3c3c3c"/><stop offset="1" stop-color="#a2a2a2"/></linearGradient></defs>${body}</svg>`;
        const name = hash(doc);
        this.todo.set(name, doc);
        if (!written.has(name)) return null;
        const e = image(`cache/prts/${name}.svg`).absolute();
        return (full ? e.left(0).top(0).size_full() : e.left(l * f).top(t * f).w(w * f).h(h * f));
      };
      return [mk(P.out, true), ...P.fields.map((c) => mk(c)), ...P.lives.map((c) => { const e = mk(c); return e ? e.loop("opacity", c.loop) : null; })].filter(Boolean);
    };
    return P;
  }

  // One hoverable, clickable tile: soft-shadow quad, face quad (slides 4px left on hover), the SVG layers, then an exact-size hit box.
  tile(id, g, x, y, w, h, o, build) {
    const P = this.plate(g, x, y, w, h);
    const hv = Boolean(o.action) && this.hov === id;
    if (build) build(P);
    const inner = div().absolute().left(hv ? -4 * P.f : 0).top(0).size_full().child(P.poly(0, 0, w, h, hv ? o.hover : o.face)).children(P.layers());
    let el = P.frame(div()).child(P.poly(0, 6, w, h, "#00000040")).child(inner);
    if (o.action) {
      el = el.child(div().id(id).absolute().left(P.hit.l).top(P.hit.t).w(P.hit.w).h(P.hit.h).cursor_pointer().on_click(o.action).on_hover((on, cx) => {
        if (on) this.hov = id; else if (this.hov === id) this.hov = null;
        cx.notify();
      }));
    }
    return el;
  }

  menu(cx) {
    const t = theme();
    const { space, tab } = activeTab();
    const list = agents();
    const sp = spaces();
    const working = list.filter((a) => a.status === "working").length;
    const blocked = list.filter((a) => a.status === "blocked").length;
    const done = list.filter((a) => a.status === "done").length;
    const attention = sp.some((s) => s.status === "blocked" || s.status === "done");
    const st = STATUS[tab?.status ?? "idle"];
    const color = { working: "#0a7fc0", blocked: "#c0700a", done: "#2e8b46" }[tab?.status] ?? "#7b8490";
    const branch = panes().find((p) => p.tab === tab?.id && p.branch)?.branch ?? space?.branch ?? "-";
    const { width: W, height: H } = this.size;
    const f = Math.max(0.5, Math.min(1.4, W / FRAME_W, (H + HDR + FOOT) / FRAME_H));
    this.view = { W, f };
    this.todo = new Map();
    const head = headFont();
    const d = this.now;
    const stamp = `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const tile = (id, g, x, y, w, h, o, build) => this.tile(id, g, x, y, w, h, o, build);
    const paper = { face: "#fbfbfb", hover: "#ffffff" };
    const tan = { face: TAN, hover: TAN_HOVER };
    const title = (P, lx, ly, bw, bh, str, size) => P.shadow(lx, ly, bw, bh, str, { size, color: "#3c3c3c", font: head, grad: true }, 2);

    // right cluster ------------------------------------------------------------------------------------------------
    const dateLine = (() => {
      const P = this.plate("R", 915, 150, 597, 20);
      P.q(0, 15, 178, 3, "#eff3f3");
      P.q(353, 15, 244, 3, "#eff3f3");
      P.shadow(188, 5, 170, 22, stamp, { size: 16, color: "#eff3f3", font: "Kode Mono", weight: "font_bold", slots: 16 }, 2);
      return P.frame(div()).children(P.layers());
    })();

    const terminal = tile("t-start", "R", 915, 189, 597, 200, { ...paper, action: enter(startHere) }, (P) => {
      P.q(20, 25, 200, 108, "#3c3c3c");
      P.q(20, 139, 200, 36, "#1c1c1c");
      P.shadow(20, 25, 190, 108, String(working), { size: 84, color: "#ffffff", font: head, end: true, slots: 3 }, 8);
      P.t(20, 139, 190, 36, `運行/${list.length}`, { size: 20, color: "#fbfbfb", end: true, dyn: true });
      title(P, 241, 29, 215, 80, "終端", 78);
      P.i("current-tag", 243, 112, 81, 32, "#b5c046");
      P.t(243, 112, 60, 32, "當前", { size: 20, color: "#ffffff" });
      P.t(243, 150, 210, 28, tab?.name ?? "-", { size: 20, color: "#3c3c3c", dyn: true });
      P.t(459, 29, 130, 14, space?.name ?? "", { size: 12, color: "#707070", font: MONO, dyn: true });
      P.t(459, 41, 130, 14, (space?.machine ?? "local").toUpperCase(), { size: 12, color: "#707070", font: MONO, dyn: true });
      P.i("tick-line", 459 + Math.min((space?.name ?? "").length, 10) * 7.3 + 8, 32, 29, 1, "#707070", true);
      P.i("tick-lines", 461, 69, 11.5, 11, "#707070");
      P.t(440, 4, 133, 18, st.label, { size: 12, color, font: MONO, weight: "font_semibold", end: true, dyn: true });
      P.live({ from: 0.3, to: 1, period: st.period }, () => P.i("diamond", 578, 7, 12, 12, color));
    });

    const countLine = (P, value, caption, ly) => {
      P.t(15, ly, 90, 40, value, { size: 34, color: "#3c3c3c", font: NUM, weight: "font_extrabold", slots: 3 });
      P.t(15 + 56, ly + 10, 190, 20, caption, { size: 11, color: "#707070", font: MONO });
    };
    const squads = tile("t-squads", "R", 844, 409, 269, 135, { ...paper, action: enter(SQUADS) }, (P) => {
      P.i("stripes-squads", 11, 12, 248, 56.5, "#3c3c3c");
      title(P, 15, 0, 240, 64, "編隊", 60);
      countLine(P, String(sp.length), "LINE UP THE SQUADS", 92);
      if (attention) P.pip(238, -6, ORANGE);
    });
    const ops = tile("t-ops", "R", 1140, 409, 269, 135, { ...paper, action: enter(ROSTER) }, (P) => {
      P.i("stripes-squads", 11, 12, 248, 56.5, "#3c3c3c");
      title(P, 15, 0, 240, 64, "幹員", 60);
      P.t(15, 64, 150, 24, "角色管理", { size: 20, color: "#b69766" });
      countLine(P, String(list.length), "ROSTER AND REPORTS", 92);
      if (blocked + done > 0) P.pip(238, -6, ORANGE);
    });
    const dark = tile("t-dark", "R", 1422, 409, 90, 135, { face: "#232425cc", hover: "#232425cc" });

    const dispatch = tile("t-dispatch", "R", 949, 564, 240, 135, { ...tan, action: enter(MISSIONS) }, (P) => {
      P.shadow(9, 78, 225, 56, "調度", { size: 48, color: "#eff3f3", font: head }, 2);
    });
    const cell = (P, lx, label, n) => {
      P.t(lx, 84, 44, 40, label, { size: 20, color: "#eff3f3" });
      P.t(lx + 52, 84, 56, 40, String(n), { size: 30, color: "#ffffff", font: NUM, weight: "font_extrabold", slots: 3 });
    };
    const pending = tile("t-pending", "R", 1189, 564, 303, 135, { ...tan, action: enter(MISSIONS) }, (P) => {
      P.q(0, 5, 298, 29, "#2a2318");
      P.t(36, 8, 200, 24, "待處理", { size: 20, color: "#eff3f3", weight: "font_bold" });
      cell(P, 36, "等待", blocked);
      cell(P, 188, "完成", done);
      if (blocked > 0) {
        P.live({ from: 0.8, to: 1, period: 900 }, () => {
          P.q(218, -14, 80, 22, RED);
          P.i("clock", 224, -9, 12, 12, "#ffffff");
          P.t(240, -14, 56, 22, `需介入 ${blocked}`, { size: 12, color: "#ffffff" });
        });
        P.pip(190, -22, ORANGE);
      } else {
        P.q(218, -14, 80, 22, "#3a2a18", "", true);
        P.t(218, -14, 80, 22, "全員正常", { size: 12, color: "#e8d3ae", mid: true, dyn: true });
      }
    });

    const missions = tile("t-missions", "R", 881, 719, 240, 120, { ...paper, action: enter(MISSIONS) }, (P) => {
      P.i("stripes-missions", 11, 12, 220, 40, "#3c3c3c");
      title(P, 11, 5, 220, 56, "任務", 48);
      P.t(15, 70, 60, 36, String(working), { size: 30, color: "#3c3c3c", font: NUM, weight: "font_extrabold", slots: 3 });
      P.t(15, 104, 120, 14, "WORKING NOW", { size: 10, color: "#707070", font: MONO });
      for (let i = 0; i < 9; i++) P.i("icon-cell", 168 + (i % 3) * 18, 58 + Math.floor(i / 3) * 18, 15, 15, i < working ? "#1d8fd0" : LINE_ART, true);
    });
    const base = tile("t-base", "R", 1141, 719, 240, 120, { ...paper, action: enter(BASE) }, (P) => {
      P.i("stripes-base", 11, 12, 220, 24.7, "#3c3c3c");
      title(P, 12, 5, 220, 56, "基建", 48);
      P.t(15, 70, 215, 22, branch, { size: 14, color: "#3c3c3c", font: MONO, weight: "font_semibold", dyn: true });
      P.t(15, 100, 120, 14, "BRANCH IN PLAY", { size: 10, color: "#707070", font: MONO });
      P.q(160, -14, 64, 22, TAN);
      P.i("icon-cell", 170, -9, 12, 12, "#ffffff");
      P.t(186, -14, 36, 22, String(space?.tabs?.length ?? 0), { size: 14, color: "#ffffff", font: NUM, weight: "font_extrabold", slots: 3 });
    });
    const depot = tile("t-depot", "R", 1381, 724, 95, 110, { face: "#363636cc", hover: "#444444dd", action: enter(DEPOT) }, (P) => {
      P.t(28, 10, 60, 28, "倉庫", { size: 20, color: "#eff3f3" });
      P.t(28, 48, 60, 36, String(terminals().filter((t) => t.name !== editor.EDITOR).length), { size: 30, color: GOLD, font: NUM, weight: "font_black", slots: 3 });
      P.t(28, 86, 60, 14, "TERMINALS", { size: 9, color: "#9aa0a8", font: MONO });
    });

    // left cluster -------------------------------------------------------------------------------------------------
    const a = topAgent(agents());
    const LINE = { blocked: "需要你回應", done: "已完成，等你查看", working: "正在運行", idle: "待命中" };
    const MOOD = { blocked: RED, done: GREEN, working: "#1d8fd0", idle: "#6f7b88" };
    const voice = tile("voice", "L", 43, 599, 450, 100, { face: a ? "#232425e6" : "#232425a0", hover: "#2d2f31f0",
      action: () => { go("term"); if (a) run("pane.focus", { pane: a.pane }); } }, (P) => {
      P.q(0, 0, 4, 100, a ? MOOD[a.status] : "#3a4048", "", true);
      P.q(-8, -8, 100, 15, a ? "#c9cc63" : "#6f7b88", "", true);
      P.t(-2, -8, 90, 15, "VOICE", { size: 12, color: "#ffffff", font: MONO, dyn: true });
      P.t(16, 26, 410, 28, a ? `${a.space_name || "-"}　${LINE[a.status] ?? ""}` : "— 目前沒有任何幹員回報 —", { size: 16, color: a ? "#ffffff" : "#ffffff66", dyn: true });
      P.t(16, 56, 410, 20, a ? clean(a.title) || a.program?.name || a.address : "", { size: 12, color: "#ffffff88", font: MONO, dyn: true });
    });
    const news = list.filter((x) => x.status === "done" || x.status === "blocked").sort((x, y) => y.seq - x.seq)[0];
    const newsTile = tile("news", "L", 43, 719, 280, 135, { face: "#d9d9d9", hover: "#e6e6e6",
      action: news ? () => { go("term"); run("pane.focus", { pane: news.pane }); } : null }, (P) => {
      P.q(-8, -6, 139, 15, "#8a200b");
      P.t(-2, -6, 130, 15, "BREAKING NEWS", { size: 12, color: "#ffffff", font: MONO });
      if (news) {
        P.q(0, 12, 4, 123, news.status === "blocked" ? RED : GREEN, "", true);
        P.t(16, 18, 250, 28, news.space_name || news.tab_name || "-", { size: 20, color: "#232425", weight: "font_bold", dyn: true });
        P.t(16, 50, 250, 20, news.status === "blocked" ? "需要你回應" : "已完成，等你查看", { size: 14, color: news.status === "blocked" ? RED : "#2e8b46", dyn: true });
        P.t(16, 78, 250, 40, clean(news.title) || news.program?.name || "", { size: 12, color: "#555a60", font: MONO, dyn: true });
      } else P.t(16, 50, 250, 30, "— 暫無需要注意的事 —", { size: 14, color: "#8a8d90", dyn: true });
    });
    const friends = tile("friends", "L", 343, 719, 150, 65, { face: "#373737", hover: "#454545", action: enter(SQUADS) }, (P) => {
      P.t(9, 9, 132, 30, "好友", { size: 20, color: "#ffffff", end: true });
    });
    const files = tile("files", "L", 343, 789, 150, 65, { face: "#e6e6e4", hover: "#f2f2f0", action: enter(() => drawerTo("d-files")) }, (P) => {
      P.t(9, 9, 132, 30, "檔案", { size: 20, color: "#373737", end: true });
    });

    // write the layers that do not exist yet (each one redraws the stage when it lands) and delete the files no tile references any more
    if (iconsReady) {
      for (const [name, doc] of this.todo) {
        if (written.has(name) || inflight.has(name)) continue;
        inflight.add(name);
        cx.spawn(async (cx) => {
          try { await fs.writeFile(`${appHome()}/cache/prts/${name}.svg`, doc); written.add(name); } catch (_e) { /* cache dir missing */ }
          inflight.delete(name);
          cx.notify();
        });
      }
      for (const name of [...written]) {
        if (this.todo.has(name)) continue;
        written.delete(name);
        fs.unlink(`${appHome()}/cache/prts/${name}.svg`).catch(() => {});
      }
    }

    return div().id("stage").relative().size_full()
      .on_size_change((size, cx) => {
        if (Math.abs(size.width - this.size.width) > 2 || Math.abs(size.height - this.size.height) > 2) { this.size = size; cx.notify(); }
      })
      .child(this.particles(t))
      .children([dateLine, terminal, squads, ops, dark, dispatch, pending, missions, base, depot, voice, newsTile, friends, files]);
  }

  footer() {
    return h_flex().size_full().items_center().px(6).font_family(MONO).text_size(10).text_color("#ffffff80")
      .child("RHODES ISLAND // PRTS · PRIMITIVE RHODES ISLAND TERMINAL SERVICE");
  }

  // ---- TERMINAL ------------------------------------------------------------------------------------------------------

  squareButton(id, icon, tip, action, sz = 44) {
    return div().id(id).relative().size(sz).flex_none().flex().items_center().justify_center().bg("#14171be6")
      .border_1().border_color("#ffffff30").text_color(WHITE).cursor_pointer()
      .hover((s) => s.bg("#232a32f0").text_color(ORANGE))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).tooltip(tip)
      .child(svg(icon).size(sz > 40 ? 22 : 20));
  }

  // One node of the map, like the game's: a circle on the spine, a dashed stem to an icon + label above or below it.
  node(n) {
    const W = NODE_W, L = NAV_LINE;
    const color = n.current ? WHITE : n.on ? ACCENT : "#d6dbe0";
    const at = (s) => div().absolute().left(Math.round(W / 2 - s / 2)).top(Math.round(L - s / 2)).size(s);
    const ring = (s, c) => at(s).rounded_full().border_1().border_color(c);
    const stem = (top, len) => v_flex().absolute().left(Math.round(W / 2) - 1).top(top).w(2).h(len).gap(5).overflow_hidden()
      .children(Array.from({ length: Math.ceil(len / 11) }, () => div().w(2).h(6).flex_none().bg("#ffffff70")));
    const icon = svg(n.icon).size(n.current ? 48 : 42).text_color(color);
    const label = title(n.zh, n.current ? 28 : 24, color, 0.98);
    const group = v_flex().absolute().left(0).w(W).items_center().gap(6)
      .children(n.up ? [icon, label] : [label, icon]);
    const r = n.current ? 30 : 22;
    return div().id(`node-${n.zh}`).relative().w(W).h(NAV_H).flex_none().cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(() => { closeNav(); n.act(); })
      .when(Boolean(n.current), (el) => el
        .child(ring(170, "#ffffff2c").loop("opacity", { from: 0.5, to: 1, period: 3200 }))
        .child(ring(104, "#ffffff55")))
      .child(n.up ? stem(110, L - r - 110) : stem(L + r, 190 - L - r))
      .child(n.up ? group.top(n.current ? 14 : 24) : group.top(196))
      .child(at(2 * r).flex().items_center().justify_center().bg("#05080e")
        .child(n.current
          ? svg("mods/prts/node-cur.svg").size(2 * r).text_color(WHITE).loop("opacity", { from: 0.65, to: 1, period: 2600 })
          : svg("mods/prts/node-dot.svg").size(2 * r).text_color(color)))
      .when(Boolean(n.on), (el) => el.child(ring(2 * r + 18, ACCENT + "88")))
      .when(Boolean(n.alert), (el) => el.child(diamond(true, Math.round(W / 2 - r - 14), L - r - 12)));
  }

  // TERMINAL top bar: back + house at left, search / settings at right. The node map is the popup (navpop).
  nav() {
    const root = layout();
    const d = find(root, "drawer"), p = find(root, "panel");
    const side = Boolean((d && !d.hidden) || (p && !p.hidden));
    return h_flex().size_full().items_center().gap(8).pl(96).pr(14).bg("#04070bd2").border_b(1).border_color("#ffffff26")
      .child(this.squareButton("back", "mods/prts/arrow-left.svg", side ? "Close the side panel" : "Back to HOME", () => (side ? closeSide() : go("home")), 36))
      .child(div().id("home-btn").relative().w(84).h(36).flex_none().flex().items_center().justify_center().bg("#14171be6")
        .border_1().border_color("#ffffffb0").text_color(WHITE).cursor_pointer()
        .hover((s) => s.bg("#232a32f0").text_color(ORANGE))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(() => toggleNav()).tooltip("Node map (cmd-;)")
        .child(svg("mods/prts/home.svg").size(22)))
      .child(div().flex_1())
      .child(this.squareButton("palette", "mods/workspace-chrome/search.svg", "Command palette", () => run("app.palette"), 36))
      .child(this.squareButton("settings", "mods/workspace-chrome/settings.svg", "Settings", () => run("app.settings"), 36));
  }

  // The popup: node map 首頁 編隊 幹員 終端 基建 任務, dark translucent like the game's top area.
  navpop() {
    const root = layout();
    const d = find(root, "drawer"), db = find(root, "drawer-body");
    const open = d && !d.hidden ? db?.active : null;
    const sort = shared("agents.sort");
    const alert = agents().some((a) => a.status === "blocked" || a.status === "done");
    const nodes = [
      { zh: "首頁", icon: "mods/prts/home.svg", act: () => go("home") },
      { zh: "編隊", icon: "mods/prts/icon-squads.svg", up: true, on: open === "d-spaces", act: SQUADS },
      { zh: "幹員", icon: "mods/prts/icon-ops.svg", on: open === "d-agents" && sort === "grouped", alert, act: ROSTER },
      { zh: "終端", icon: "mods/prts/diamond.svg", up: true, current: true, act: () => { closeSide(); startHere(); } },
      { zh: "基建", icon: "mods/prts/icon-base.svg", up: true, on: baseOn(), act: BASE },
      { zh: "任務", icon: "mods/prts/icon-maze.svg", on: open === "d-agents" && sort !== "grouped", act: MISSIONS },
    ];
    const on = this.phase === 1;
    return div().size_full().relative().bg("#05080eeb").border_b(1).border_color("#ffffff40")
      .opacity(on ? 1 : 0).transition("opacity", { duration: on ? 220 : 180, easing: "ease-out" })
      .child(div().absolute().left(0).right(0).top(NAV_LINE - 18).h(36).bg("#ffffff0a").border_t(1).border_b(1).border_color("#ffffff14"))
      .child(div().absolute().left(0).right(0).top(NAV_LINE).h(1).bg("#ffffff38"))
      .child(div().absolute().right(24).bottom(10).font_family(MONO).text_size(10).text_color("#ffffff55").child("PRTS // NODE MAP"))
      .child(h_flex().size_full().justify_center().gap(28).children(nodes.map((n) => this.node(n))));
  }

  // 前往上一次作戰: shown only while some other agent is blocked or done. Renders nothing otherwise.
  lastop(cx) {
    const a = topAgent(agents().filter((x) => x.status === "blocked" || x.status === "done"), true);
    if (!a) { this.shown = null; return div().w(0).h(0); }
    const hot = a.status === "blocked";
    // A new agent (or a new state) slides the card in again, like the toasts.
    const key = `${a.address}:${a.status}`;
    if (this.shown !== key) {
      this.shown = key;
      this.slid = false;
      cx.timer.after(20, (cx) => { this.slid = true; cx.notify(); });
    }
    return v_flex().id("lastop").w(230).cursor_pointer().on_click(() => run("pane.focus", { pane: a.pane }))
      .relative().left(this.slid ? 0 : 40).opacity(this.slid ? 1 : 0)
      .transition("left", { duration: 260, easing: "ease-out" }).transition("opacity", { duration: 220, easing: "ease-out" })
      .child(h_flex().h(22).px(10).items_center().gap(6).bg("#14171b")
        .child(svg("mods/prts/diamond.svg").size(9).text_color(hot ? RED : GREEN).loop("opacity", { from: 0.35, to: 1, period: hot ? 900 : 2400 }))
        .child(div().font_family(ZH).text_size(12).text_color("#ffffffdd").child("前往上一次作戰")))
      .child(h_flex().h(46).px(10).items_center().gap(8).bg(PAPER).hover((s) => s.bg(PAPER_HOVER))
        .child(div().flex_1().min_w(0).font_family(ZH).text_size(16).text_color(INK).truncate().child(a.space_name || a.tab_name || "-"))
        .child(div().flex_none().font_family(ZH).text_size(12).text_color(hot ? RED : "#2e8b46").child(hot ? "需介入" : "已完成")));
  }

  // An overlay closed from outside (Esc, a click beside the popup): forget it so the house button opens again at once.
  async close() {
    const id = props()?.overlay;
    if (id && globalThis.__prtsNav === id) globalThis.__prtsNav = null;
    if (id && globalThis.__prtsMission === id) globalThis.__prtsMission = null;
  }

  dismiss() {
    const p = props();
    if (p?.role === "mission" && globalThis.__prtsMission === p.overlay) globalThis.__prtsMission = null;
    try { closeOverlay(p.overlay); } catch (_e) { /* already closed */ }
  }

  // The emblem: a local image the person supplies (backgrounds/prts-emblem.png), else the bundled original triangle.
  emblem(w) {
    const h = Math.round(w * 0.875);
    if (globalThis.__prtsEmblem) return image(EMBLEM_FILE).w(w).h(h).flex_none();
    return div().relative().w(w).h(h).flex_none()
      .child(image("mods/prts/emblem.svg").absolute().left(0).top(0).w(w).h(h))
      .child(div().absolute().left(0).top(Math.round(h * 0.79)).w(w).flex().justify_center()
        .child(div().font_family(HEAVY).font_extrabold().text_size(Math.round(w * 0.075)).text_color(WHITE).child("P R T S")));
  }

  // Boot, after the game's: a yellow wireframe sphere around the server card while a line grows in from the left,
  // then the emblem over a crosshair grid, then a fade.
  boot() {
    const on = this.phase >= 1, out = this.phase === 2, two = this.scene === 2;
    const fade = (el, show, ms = 400) => el.opacity(show ? 1 : 0).transition("opacity", { duration: ms, easing: "ease-in-out" });
    const sphere = fade(v_flex().absolute().left(0).top(0).size_full().items_center().justify_center().gap(34), on && !two)
      .child(div().relative().size(440).flex_none()
        .child(svg("mods/prts/geo.svg").absolute().left(0).top(0).size(440).text_color("#e8c21a").spin(60000))
        .child(div().absolute().left(155).top(120).w(130).h(200).border_1().border_color("#ffffff66").bg("#ffffff0c")
          .child(v_flex().size_full().items_center().gap(2).child(div().h(24))
            .child(div().font_family(ZH).text_size(11).text_color("#ffffff99").child("服務器"))
            .child(div().font_family(ZH).text_size(24).text_color("#ffffffdd").child("泰拉"))
            .child(h_flex().items_start().mt(10)
              .child(div().font_family(NUM).text_size(16).text_color("#ffffffaa").child("#"))
              .child(div().font_family(NUM).text_size(64).text_color("#ffffffee").child("0"))))))
      .child(div().font_family(ZH).text_size(14).text_color("#ffffffcc").child("正在嘗試與 Rhodes Island 取得神經連接"));
    const line = fade(h_flex().absolute().left(0).top(0).size_full().items_center(), on && !two)
      .child(div().relative().flex_1().h(18).overflow_hidden()
        .child(div().absolute().left(0).top(8).h(2).w(on ? 3000 : 0).bg("#e8c21a").transition("width", { duration: 3000, easing: "ease-in-out" }))
        .child(div().absolute().right(10).top(-4).font_family(MONO).text_size(11).text_color("#e8c21a").child(`${this.pct}%`)))
      .child(div().w(460).flex_none())
      .child(div().relative().flex_1().h(18).overflow_hidden()
        .child(div().absolute().right(0).top(8).h(2).w(on ? 3000 : 0).bg("#e8c21a").transition("width", { duration: 3000, easing: "ease-in-out" })));
    const dots = v_flex().gap(36).children([0, 1, 2, 3].map(() => h_flex().gap(36).children([0, 1, 2, 3, 4].map(() => div().size(3).bg("#ffffff55")))));
    const mark = fade(v_flex().absolute().left(0).top(0).size_full().items_center().justify_center(), two, 600)
      .child(div().absolute().left(0).top(0).size_full().flex().items_center()
        .child(div().w_full().h(1).bg("#ffffff26")))
      .child(h_flex().items_center().gap(60)
        .child(div().w(220).flex_none())
        .child(this.emblem(300))
        .child(div().w(220).flex_none().child(dots)))
      .child(div().absolute().bottom(70).left(0).w_full().flex().justify_center()
        .child(div().font_family(ZH).text_size(15).text_color("#ffffff88").child(this.tip)));
    return div().id("boot").size_full().relative().bg("#141619").cursor_pointer()
      .opacity(on && !out ? 1 : 0).transition("opacity", { duration: out ? 500 : 350, easing: "ease-in-out" })
      .on_click(() => this.dismiss())
      .child(sphere).child(line).child(mark)
      .child(div().absolute().left(0).bottom(0).w_full().h(64).bg("#0b0c0e")
        .child(h_flex().size_full().px(28).items_center().justify_between().font_family(MONO).text_size(11).text_color("#ffffff66")
          .child("PRTS // PRIMITIVE RHODES ISLAND TERMINAL SERVICE")
          .child(`ID:${String(spaces().length).padStart(4, "0")}-${String(agents().length).padStart(4, "0")}`)));
  }

  // 任務完成 banner, after the game's; drawn in overlays.js.
  mission() {
    const p = props();
    return missionView({ on: this.phase >= 1, out: this.phase === 2, space: p.space, title: p.title, pane: p.pane,
      height: MISSION_H, bandH: BAND_H, emblem: (w) => this.emblem(w), ZH, HEAVY, MONO, WHITE,
      onClick: { dismiss: () => this.dismiss(), focus: (_e, cx) => { cx.stop_propagation(); if (p.pane) run("pane.focus", { pane: p.pane }); this.dismiss(); } } });
  }

  render(cx) {
    const t = theme();
    const role = props()?.role;
    if (role === "top" || role === "nav") watchDone();
    switch (role) {
      case "boot": return this.boot();
      case "mission": return this.mission();
      case "menu": return this.menu(cx);
      case "footer": return this.footer();
      case "nav": return this.nav();
      case "navpop": return this.navpop();
      case "curtain": return curtainView({ phase: this.phase, tip: this.tip, emblem: (w) => this.emblem(w), ZH, WHITE });
      case "lastop": return this.lastop(cx);
      default: return this.top();
    }
  }
}
