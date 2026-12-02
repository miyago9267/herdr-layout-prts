// PRTS editor: one nvim in a core terminal named "prts-editor", shown by the layout's `editor` block.
// A host script keeps that terminal alive (Herdr deletes a layout block whose terminal exits), nvim runs
// inside it with one tabpage per space, and all state is derived from terminals() and the nvim socket.
import { appHome, spaces, terminals, focused, panes, run, exec, notify, layout, shared } from "herdr";

export const EDITOR = "prts-editor";
const dir = () => `${appHome()}/mods/prts`;
let uid;
async function paths() {
  uid ??= (await exec("id", ["-u"])).stdout.trim();
  return { sock: `/tmp/prts-ed-${uid}.sock`, fifo: `/tmp/prts-ed-${uid}.fifo` };
}
const hostTerm = () => terminals().find((t) => t.name === EDITOR && t.state === "live");
const activeSpace = () => spaces().find((s) => s.active);
const sleep = (ms) => exec("sleep", [String(ms / 1000)]);

export function isEditorTerminal(address) { return terminals().some((t) => t.name === EDITOR && (t.address === address || t.name === address)); }

function nodeHidden(n, id = "editor") {
  if (!n || typeof n !== "object") return undefined;
  if (n.id === id) return Boolean(n.hidden);
  for (const c of n.children ?? []) { const r = nodeHidden(c, id); if (r !== undefined) return r; }
  return undefined;
}
const EDITOR_NODE = { id: "editor", type: "block", hidden: true, min: 120, size: { weight: 1 }, content: { terminal: EDITOR } }; // keep equal to layouts/prts.json
function findNode(n, id) {
  if (!n || typeof n !== "object") return undefined;
  if (n.id === id) return n;
  for (const c of n.children ?? []) { const r = findNode(c, id); if (r) return r; }
  return undefined;
}
// Herdr deletes the editor block (and writes the layout file) when its terminal ends. Put it back once per run,
// but never through a symlinked layout file: layout.set would write into the repo.
async function repair() {
  if (globalThis.__prtsEditorFixed2) return;
  const tree = layout();
  if (!findNode(tree, "console") || findNode(tree, "editor")) return;
  globalThis.__prtsEditorFixed2 = true;
  const link = await exec("readlink", [`${appHome()}/layouts/prts.json`]);
  if (link.code === 0 && link.stdout.trim()) { notify({ title: "編輯區", body: "layouts/prts.json 是 symlink，請在 repo 跑 install.sh 後再用", level: "warning" }); return; }
  // layout.set takes the tree from the layout file; a call through run() rejects trees this deep.
  const file = await exec("cat", [`${appHome()}/layouts/prts.json`]);
  const next = JSON.parse(file.stdout), con = findNode(next, "console");
  if (findNode(next, "editor") || !con) return;
  const i = con.children.findIndex((c) => c.id === "strip");
  con.children.splice(i + 1, 0, EDITOR_NODE);
  const r = await exec("herdr-app", ["do", "layout.set", JSON.stringify({ layout: next })]);
  if (r.code !== 0) notify({ title: "編輯區", body: `layout.set: ${r.stdout || r.stderr}`, level: "error" });
}
export const shown = () => nodeHidden(layout()) === false;
const show = () => run("layout.show", { id: "editor" });
const hide = () => run("layout.hide", { id: "editor" });

async function nv(expr) {
  const { sock } = await paths();
  return exec("nvim", ["--server", sock, "--remote-expr", expr], { timeout: 4000 });
}
const nvimLive = async () => Boolean(hostTerm()) && (await nv("1")).code === 0;
async function lua(mode, sid, folder, file) {
  const r = await nv(`luaeval('dofile(_A[1])(_A[2],_A[3],_A[4],_A[5])', ${JSON.stringify([`${dir()}/editor.lua`, mode, sid, folder, file])})`);
  return r.code === 0 ? r.stdout.trim() : null;
}

// Starts the host terminal and nvim when missing; resolves once nvim answers on its socket.
async function ensureNvim(folder) {
  const { sock, fifo } = await paths();
  const fresh = !hostTerm();
  if (fresh) {
    const r = await exec("hc", ["run", "--bg", "--no-parent", "--name", EDITOR, "--cwd", appHome(), "--", "sh", `${dir()}/editor.sh`, sock, fifo]);
    if (r.code !== 0) throw new Error(r.stderr || "cannot start the editor host");
    for (let i = 0; i < 20 && !hostTerm(); i++) await sleep(100);
  }
  if (await nvimLive()) return fresh;
  await exec("sh", ["-c", 'printf "%s\\n" "$1" >"$2"', "x", folder, fifo], { timeout: 3000 });
  for (let i = 0; i < 40; i++) { if ((await nv("1")).code === 0) return fresh; await sleep(150); }
  throw new Error("nvim did not start");
}

export async function openFile(path) {
  const sp = activeSpace();
  if (!sp) return false;
  if (sp.machine) { notify({ title: "編輯區", body: "遠端 space 目前不支援，改用預覽", level: "warning" }); return false; }
  try {
    const fresh = await ensureNvim(sp.folder || "/");
    await lua("go", sp.id, sp.folder || "/", path);
    // A block only attaches to its terminal when the layout loads, so a host started just now needs one reload.
    // The reload also resets the band to hidden, so the same script shows and focuses it afterwards.
    if (fresh) { reload(); return true; }
    show();
    await sleep(150);
    focusEditor();
    return true;
  } catch (e) { notify({ title: "編輯區", body: String(e.message ?? e), level: "error" }); return false; }
}

function reload() {
  const name = shared("layout");
  exec("sh", ["-c", `(herdr-app do layout.switch '{"name":"main"}'; sleep 1; herdr-app do layout.switch '{"name":"'"$1"'"}'; sleep 2; herdr-app do layout.show '{"id":"editor"}'; herdr-app do pane.focus '{"terminal":"prts-editor"}') >/dev/null 2>&1 &`, "x", String(name)]);
}

export function focusEditor() { if (hostTerm()) run("pane.focus", { terminal: EDITOR }); }
export function focusTerminal() {
  const f = focused(), p = panes().find((x) => x.tab === f?.tab);
  if (p) run("pane.focus", { pane: p.pane });
}
export async function swapFocus() {
  const f = focused();
  if (f?.pane === null && f.terminal && isEditorTerminal(f.terminal)) focusTerminal();
  else if (shown() && await nvimLive()) focusEditor();
}

export async function toggle() {
  if (shown()) { hide(); return; }
  const sp = activeSpace();
  if (sp && !sp.machine && ((await nvimLive()) && await lua("has", sp.id, "", "") === "1")) { show(); return; }
  if (sp && !sp.machine) { try { await ensureNvim(sp.folder || "/"); await lua("go", sp.id, sp.folder || "/", ""); show(); } catch (e) { notify({ title: "編輯區", body: String(e.message ?? e), level: "error" }); } }
}

let lastSpace;
// Polled by one copy: hide when nvim quit, follow the active space (show its tabpage, or hide when it has none).
export async function tick() {
  await repair();
  const sp = activeSpace();
  if (shown() && !(await nvimLive())) { hide(); return; }
  if (!sp || sp.id === lastSpace || !hostTerm()) return;
  lastSpace = sp.id;
  const has = (await nvimLive()) && !sp.machine && (await lua("has", sp.id, "", "")) === "1";
  if (has) show(); else if (shown()) hide();
}

// cmd-w in the editor closes its buffer; the tab below stays. Elsewhere it is the usual tab.close.
export async function closeKey() {
  const f = focused();
  if (f?.pane === null && f.terminal && isEditorTerminal(f.terminal)) { const { sock } = await paths(); await exec("nvim", ["--server", sock, "--remote-send", "<Cmd>bdelete<CR>"], { timeout: 3000 }); }
  else run("tab.close");
}

// Test entry: mod commands take no arguments, so the path comes from /tmp/prts-open-<uid>.
export async function openTest() {
  const { fifo } = await paths();
  const r = await exec("cat", [fifo.replace("fifo", "open").replace("prts-ed-", "prts-open-")]);
  const path = r.stdout.trim();
  if (path) await openFile(path);
}
