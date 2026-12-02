// PRTS, two screens in one layout (layouts/prts.json): HOME (tiles over the wallpaper) and TERMINAL (slim top bar + big terminal, node map in a popup).
// One mod, roles picked by props.role:
//   top     HOME 40px transparent window-drag strip (also hosts the key-command listener)
//   menu    HOME stage: drifting particles, the date line, and every tile as a warped quad (終端 / 編隊 / 幹員 / 調度 / 待處理 / 任務 / 基建 / 倉庫,
//           plus the left cards VOICE / BREAKING NEWS / 好友 / 檔案); one-point perspective via warp(), paint_path faces, level text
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
// One-point perspective: y shrinks or grows around the horizon yh with distance from x0 (factor 1 there, 1 + k at span away).
// R: vanishing point to the left (right cluster grows toward the right edge). L: vanishing point to the right.
const PERSP = { R: { yh: 470, x0: 844, span: 668, k: 0.14 }, L: { yh: 470, x0: 493, span: 458, k: 0.08 } };
const warp = (g, x, y) => { const p = PERSP[g]; return p.yh + (y - p.yh) * (1 + p.k * Math.abs(x - p.x0) / p.span); };
let headCache;
const headFont = () => (headCache ??= fonts().includes("AaXingGui") ? "AaXingGui" : ZH);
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

// Key commands ("prts.<name>" in keys.json): toggle, nav, home, term, squads, roster, missions, base, boot, mission (demo), toast (demo).
function command(c) {
  const jump = { squads: SQUADS, roster: ROSTER, missions: MISSIONS, base: BASE };
  if (c === "toggle") toggle();
  else if (c === "nav") toggleNav();
  else if (c === "boot") openBoot();
  else if (c === "toast") notify({ title: "PRTS 通知預覽", body: "所有通知都會用這張卡片顯示", level: "success" });
  else if (c === "mission") openMission({ pane: null, space_name: "DEMO", title: "mission accomplished preview" });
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
    if (role === "nav" && !globalThis.__prtsBooted) openBoot();
    cx.timer.every(60000, (cx) => { this.now = new Date(); cx.notify(); });
    // One listener per screen: the HOME strip and the TERMINAL nav band take the toggle key.
    if (role === "top" || role === "nav") {
      cx.spawn(async (cx) => {
        for (;;) { const c = await nextCommand(); command(c); cx.notify(); }
      });
    }
  }

  // ---- HOME ----------------------------------------------------------------------------------------------------------
  // One stage block. Every tile is a plate(): a 1512x982-frame rectangle (x, y, w, h) that is warped into a quad by warp(),
  // so the same numbers place the tile and shape its face. Text and icons stay level and sit at the warped y of their anchor.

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
    const ys = [warp(g, x, y), warp(g, x + w, y), warp(g, x, y + h), warp(g, x + w, y + h)];
    const ox = x - 12, oy = Math.min(ys[0], ys[1]) - 14, bw = w + 24, bh = Math.max(ys[2], ys[3]) + 14 - oy;
    const rel = (px, py) => [(px - ox) * f, (warp(g, px, py) - oy) * f];
    const u = (n) => Math.round(n * f);
    const P = {
      u, f,
      frame: (el) => el.absolute().left((g === "R" ? W - (FRAME_W - ox) * f : ox * f)).top(oy * f - HDR).w(bw * f).h(bh * f),
      // filled quad of a sub-rectangle (tile-local design units)
      poly: (lx, ly, pw, ph, color) => {
        const b = PathBuilder.fill();
        [[lx, ly], [lx + pw, ly], [lx + pw, ly + ph], [lx, ly + ph]].forEach(([a, c], i) => {
          const [px, py] = rel(x + a, y + c);
          if (i) b.line_to(px, py); else b.move_to(px, py);
        });
        return globalThis.window.paint_path(b.close().build(), color).absolute().left(0).top(0).size_full();
      },
      // level box whose top follows the warped edge at its horizontal centre
      box: (lx, ly, bw2, bh2) => h_flex().absolute().left((x + lx - ox) * f).top(rel(x + lx + bw2 / 2, y + ly)[1]).w(bw2 * f).h(bh2 * f).items_center(),
    };
    P.text = (lx, ly, bw2, bh2, str, { size, color, font = ZH, end = false, weight } = {}) => {
      let d = div().font_family(font).text_size(u(size)).text_color(color).truncate().child(str);
      if (weight) d = d[weight]();
      const b = P.box(lx, ly, bw2, bh2);
      return (end ? b.justify_end() : b).child(d);
    };
    P.shadow = (lx, ly, bw2, bh2, str, o, off) => [P.text(lx + off / 1, ly + off, bw2, bh2, str, { ...o, color: "#00000080" }), P.text(lx, ly, bw2, bh2, str, o)];
    return P;
  }

  // One hoverable, clickable tile: soft-shadow quad, face quad (slides 4px left on hover), then the kids.
  tile(id, g, x, y, w, h, o, build) {
    const P = this.plate(g, x, y, w, h);
    const hv = Boolean(o.action) && this.hov === id;
    const face = P.poly(0, 0, w, h, hv ? o.hover : o.face);
    const inner = div().absolute().left(hv ? -P.u(4) : 0).top(0).size_full().child(face).children((build ? build(P) : []).flat().filter(Boolean));
    let el = P.frame(div().id(id)).child(P.poly(0, 6, w, h, "#00000040")).child(inner);
    if (o.action) {
      el = el.cursor_pointer().on_click(o.action).on_hover((on, cx) => {
        if (on) this.hov = id; else if (this.hov === id) this.hov = null;
        cx.notify();
      });
    }
    return el;
  }

  menu() {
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
    const head = headFont();
    const kode = fonts().includes("Kode Mono") ? "Kode Mono" : MONO;
    const d = this.now;
    const stamp = `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const tile = (id, g, x, y, w, h, o, build) => this.tile(id, g, x, y, w, h, o, build);
    const paper = { face: "#fbfbfb", hover: "#ffffff" };
    const tan = { face: TAN, hover: TAN_HOVER };

    // svg mask pinned at a tile-local anchor (left follows x, top follows the warped edge there)
    const icon = (P, file, lx, ly, w, h, tint) => {
      const b = P.box(lx, ly, w, h);
      return b.child(svg(`mods/prts/${file}.svg`).w(P.u(w)).h(P.u(h)).text_color(tint));
    };

    // right cluster ------------------------------------------------------------------------------------------------
    const dateLine = (() => {
      const P = this.plate("R", 915, 150, 597, 20);
      return P.frame(div())
        .child(P.poly(0, 15, 178, 3, "#eff3f3"))
        .child(P.poly(353, 15, 244, 3, "#eff3f3"))
        .children(P.shadow(188, 5, 170, 22, stamp, { size: 16, color: "#eff3f3", font: kode, weight: "font_bold" }, 2));
    })();

    const terminal = tile("t-start", "R", 915, 189, 597, 200, { ...paper, action: enter(startHere) }, (P) => [
      P.poly(20, 25, 200, 108, "#3c3c3c"),
      P.poly(20, 139, 200, 36, "#1c1c1c"),
      P.shadow(20, 25, 190, 108, String(working), { size: 84, color: "#ffffff", font: head, end: true }, 8),
      P.text(20, 139, 190, 36, `運行/${list.length}`, { size: 20, color: "#fbfbfb", end: true }),
      P.text(241, 29, 215, 80, "終端", { size: 78, color: "#3c3c3c", font: head }),
      icon(P, "current-tag", 243, 112, 81, 32, "#b5c046"),
      P.text(243, 112, 60, 32, "當前", { size: 20, color: "#ffffff" }),
      P.text(243, 150, 210, 28, tab?.name ?? "-", { size: 20, color: "#3c3c3c" }),
      P.text(459, 29, 130, 14, space?.name ?? "", { size: 12, color: "#707070", font: MONO }),
      P.text(459, 41, 130, 14, (space?.machine ?? "local").toUpperCase(), { size: 12, color: "#707070", font: MONO }),
      icon(P, "tick-line", 459 + Math.min((space?.name ?? "").length, 10) * 7.3 + 8, 32, 29, 1, "#707070"),
      icon(P, "tick-lines", 461, 69, 11.5, 11, "#707070"),
      P.box(440, 4, 150, 18).justify_end().gap(P.u(5))
        .child(div().font_family(MONO).text_size(P.u(12)).font_semibold().text_color(color).child(st.label))
        .child(svg("mods/prts/diamond.svg").size(P.u(12)).text_color(color).loop("opacity", { from: 0.3, to: 1, period: st.period })),
    ]);

    const countLine = (P, value, caption, ly) => [
      P.text(15, ly, 90, 40, value, { size: 34, color: "#3c3c3c", font: NUM, weight: "font_extrabold" }),
      P.text(15 + 56, ly + 10, 190, 20, caption, { size: 11, color: "#707070", font: MONO }),
    ];
    const squads = tile("t-squads", "R", 844, 409, 269, 135, { ...paper, action: enter(SQUADS) }, (P) => [
      icon(P, "stripes-squads", 11, 12, 248, 56.5, "#3c3c3c"),
      P.text(15, 0, 240, 64, "編隊", { size: 60, color: "#3c3c3c", font: head }),
      countLine(P, String(sp.length), "LINE UP THE SQUADS", 92),
      attention ? this.pip(P, 238, -6, ORANGE) : null,
    ]);
    const ops = tile("t-ops", "R", 1140, 409, 269, 135, { ...paper, action: enter(ROSTER) }, (P) => [
      icon(P, "stripes-squads", 11, 12, 248, 56.5, "#3c3c3c"),
      P.text(15, 0, 240, 64, "幹員", { size: 60, color: "#3c3c3c", font: head }),
      P.text(15, 64, 150, 24, "角色管理", { size: 20, color: "#b69766" }),
      countLine(P, String(list.length), "ROSTER AND REPORTS", 92),
      blocked + done > 0 ? this.pip(P, 238, -6, ORANGE) : null,
    ]);
    const dark = tile("t-dark", "R", 1422, 409, 90, 135, { face: "#232425cc", hover: "#232425cc" });

    const dispatch = tile("t-dispatch", "R", 949, 564, 240, 135, { ...tan, action: enter(MISSIONS) }, (P) => [
      P.text(9, 78, 225, 56, "調度", { size: 48, color: "#eff3f3", font: head }),
    ]);
    const cell = (P, lx, label, n) => P.box(lx, 84, 110, 40).gap(P.u(8))
      .child(div().font_family(ZH).text_size(P.u(20)).text_color("#eff3f3").child(label))
      .child(div().font_family(NUM).font_extrabold().text_size(P.u(30)).text_color("#ffffff").child(String(n)));
    const pending = tile("t-pending", "R", 1189, 564, 303, 135, { ...tan, action: enter(MISSIONS) }, (P) => [
      P.poly(0, 5, 298, 29, "#2a2318"),
      P.text(36, 8, 200, 24, "待處理", { size: 20, color: "#eff3f3", weight: "font_bold" }),
      cell(P, 36, "等待", blocked),
      cell(P, 188, "完成", done),
      blocked > 0
        ? [P.box(218, -14, 80, 22).justify_center().gap(P.u(4)).bg(RED).child(svg("mods/prts/clock.svg").size(P.u(12)).text_color("#ffffff"))
          .child(div().font_family(ZH).text_size(P.u(12)).text_color("#ffffff").child(`需介入 ${blocked}`)).loop("opacity", { from: 0.8, to: 1, period: 900 }),
          this.pip(P, 190, -22, ORANGE)]
        : P.box(218, -14, 80, 22).justify_center().bg("#3a2a18")
          .child(div().font_family(ZH).text_size(P.u(12)).text_color("#e8d3ae").child("全員正常")),
    ]);

    const cells = (P) => Array.from({ length: 9 }, (_, i) => svg("mods/prts/icon-cell.svg").size(P.u(15)).text_color(i < working ? "#1d8fd0" : LINE_ART));
    const missions = tile("t-missions", "R", 881, 719, 240, 120, { ...paper, action: enter(MISSIONS) }, (P) => [
      icon(P, "stripes-missions", 11, 12, 220, 40, "#3c3c3c"),
      P.text(11, 5, 220, 56, "任務", { size: 48, color: "#3c3c3c", font: head }),
      P.text(15, 70, 60, 36, String(working), { size: 30, color: "#3c3c3c", font: NUM, weight: "font_extrabold" }),
      P.text(15, 104, 120, 14, "WORKING NOW", { size: 10, color: "#707070", font: MONO }),
      P.box(168, 58, 60, 56).items_start().flex_wrap().gap(P.u(3)).children(cells(P)),
    ]);
    const base = tile("t-base", "R", 1141, 719, 240, 120, { ...paper, action: enter(BASE) }, (P) => [
      icon(P, "stripes-base", 11, 12, 220, 24.7, "#3c3c3c"),
      P.text(12, 5, 220, 56, "基建", { size: 48, color: "#3c3c3c", font: head }),
      P.text(15, 70, 215, 22, branch, { size: 14, color: "#3c3c3c", font: MONO, weight: "font_semibold" }),
      P.text(15, 100, 120, 14, "BRANCH IN PLAY", { size: 10, color: "#707070", font: MONO }),
      P.box(160, -14, 64, 22).justify_center().gap(P.u(4)).bg(TAN)
        .child(svg("mods/prts/icon-cell.svg").size(P.u(12)).text_color("#ffffff"))
        .child(div().font_family(NUM).font_extrabold().text_size(P.u(14)).text_color("#ffffff").child(String(space?.tabs?.length ?? 0))),
    ]);
    const depot = tile("t-depot", "R", 1381, 724, 95, 110, { face: "#363636cc", hover: "#444444dd", action: enter(DEPOT) }, (P) => [
      P.text(28, 10, 60, 28, "倉庫", { size: 20, color: "#eff3f3" }),
      P.text(28, 48, 60, 36, String(terminals().length), { size: 30, color: GOLD, font: NUM, weight: "font_black" }),
      P.text(28, 86, 60, 14, "TERMINALS", { size: 9, color: "#9aa0a8", font: MONO }),
    ]);

    // left cluster -------------------------------------------------------------------------------------------------
    const a = topAgent(agents());
    const LINE = { blocked: "需要你回應", done: "已完成，等你查看", working: "正在運行", idle: "待命中" };
    const MOOD = { blocked: RED, done: GREEN, working: "#1d8fd0", idle: "#6f7b88" };
    const voice = tile("voice", "L", 43, 599, 450, 100, { face: a ? "#232425e6" : "#232425a0", hover: "#2d2f31f0",
      action: () => { go("term"); if (a) run("pane.focus", { pane: a.pane }); } }, (P) => [
      P.poly(0, 0, 4, 100, a ? MOOD[a.status] : "#3a4048"),
      P.poly(-8, -8, 100, 15, a ? "#c9cc63" : "#6f7b88"),
      P.text(-2, -8, 90, 15, "VOICE", { size: 12, color: "#ffffff", font: MONO }),
      P.text(16, 26, 410, 28, a ? `${a.space_name || "-"}　${LINE[a.status] ?? ""}` : "— 目前沒有任何幹員回報 —", { size: 16, color: a ? "#ffffff" : "#ffffff66" }),
      P.text(16, 56, 410, 20, a ? clean(a.title) || a.program?.name || a.address : "", { size: 12, color: "#ffffff88", font: MONO }),
    ]);
    const news = list.filter((x) => x.status === "done" || x.status === "blocked").sort((x, y) => y.seq - x.seq)[0];
    const newsTile = tile("news", "L", 43, 719, 280, 135, { face: "#d9d9d9", hover: "#e6e6e6",
      action: news ? () => { go("term"); run("pane.focus", { pane: news.pane }); } : null }, (P) => [
      P.poly(-8, -6, 139, 15, "#8a200b"),
      P.text(-2, -6, 130, 15, "BREAKING NEWS", { size: 12, color: "#ffffff", font: MONO }),
      news
        ? [P.poly(0, 12, 4, 123, news.status === "blocked" ? RED : GREEN),
          P.text(16, 18, 250, 28, news.space_name || news.tab_name || "-", { size: 20, color: "#232425", weight: "font_bold" }),
          P.text(16, 50, 250, 20, news.status === "blocked" ? "需要你回應" : "已完成，等你查看", { size: 14, color: news.status === "blocked" ? RED : "#2e8b46" }),
          P.text(16, 78, 250, 40, clean(news.title) || news.program?.name || "", { size: 12, color: "#555a60", font: MONO })]
        : P.text(16, 50, 250, 30, "— 暫無需要注意的事 —", { size: 14, color: "#8a8d90" }),
    ]);
    const friends = tile("friends", "L", 343, 719, 150, 65, { face: "#373737", hover: "#454545", action: enter(SQUADS) }, (P) => [
      P.text(9, 9, 132, 30, "好友", { size: 20, color: "#ffffff", end: true }),
    ]);
    const files = tile("files", "L", 343, 789, 150, 65, { face: "#e6e6e4", hover: "#f2f2f0", action: enter(() => drawerTo("d-files")) }, (P) => [
      P.text(9, 9, 132, 30, "檔案", { size: 20, color: "#373737", end: true }),
    ]);

    return div().id("stage").relative().size_full()
      .on_size_change((size, cx) => {
        if (Math.abs(size.width - this.size.width) > 2 || Math.abs(size.height - this.size.height) > 2) { this.size = size; cx.notify(); }
      })
      .child(this.particles(t))
      .children([dateLine, terminal, squads, ops, dark, dispatch, pending, missions, base, depot, voice, newsTile, friends, files]);
  }

  // blinking diamond at a tile-local anchor
  pip(P, lx, ly, tint) {
    return P.box(lx, ly, 18, 18).child(svg("mods/prts/diamond.svg").size(P.u(18)).text_color(tint).loop("opacity", { from: 0.5, to: 1, period: 1500 }));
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
      case "menu": return this.menu();
      case "footer": return this.footer();
      case "nav": return this.nav();
      case "navpop": return this.navpop();
      case "curtain": return curtainView({ phase: this.phase, tip: this.tip, emblem: (w) => this.emblem(w), ZH, WHITE });
      case "lastop": return this.lastop(cx);
      default: return this.top();
    }
  }
}
