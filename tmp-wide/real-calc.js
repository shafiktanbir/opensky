// The real app, its own private AI and the real macOS Calculator, on a throwaway machine with a made-up very wide screen.
// node real-calc.js <opensky folder> <models folder> <times>   NOCLOSER=1 leaves the closer look out. KEYS=8,5
const { spawn, execFileSync } = require("node:child_process"); const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const [, , dir, models, times = "1"] = process.argv; const name = process.env.NOCLOSER ? "before" : "after";
const out = path.resolve("shots/" + name); fs.mkdirSync(out, { recursive: true });
const script = (...lines) => { try { return execFileSync("osascript", lines.flatMap((l) => ["-e", l]), { timeout: 30000, stdio: ["ignore", "pipe", "pipe"] }).toString().trim(); } catch (e) { return "? " + String(e.stderr || e.message).slice(0, 160); } };
async function page(port, match) {
  for (let i = 0; i < 80; i++) { await wait(500); const p = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((p) => p.url.includes(match))).catch(() => null); if (!p) continue;
    const ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j))); let id = 0;
    return (expression) => new Promise((resolve) => { const mine = ++id; const f = (e) => { const m = JSON.parse(e.data); if (m.id !== mine) return; ws.removeEventListener("message", f); resolve(m.result?.result?.value ?? m.result?.exceptionDetails?.exception?.description); }; ws.addEventListener("message", f); ws.send(JSON.stringify({ id: mine, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } })); }); }
  throw Error("No page " + match);
}
const shows = () => { execFileSync("pbcopy", { input: "nothing" }); const r = script('tell application "Calculator" to activate', "delay 0.4", 'tell application "System Events" to keystroke "c" using command down', "delay 0.4"); return r.startsWith("?") ? r : execFileSync("pbpaste").toString().trim().replace(/[^0-9.,−-]/g, "") || "nothing"; };
(async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "osky-")); fs.symlinkSync(path.resolve(models), path.join(data, "models"));
  fs.writeFileSync(path.join(data, "preferences.json"), JSON.stringify({ onboarded: true, automaticUpdates: false, provider: "here", reviewMode: "never", asksLess: true, voice: false }));
  let errors = ""; const app = spawn(require("electron"), [path.resolve(dir), "--user-data-dir=" + data, "--remote-debugging-port=9333"], { stdio: ["ignore", "pipe", "pipe"], cwd: path.resolve(dir), env: { ...process.env, DUMP: out, ELECTRON_ENABLE_LOGGING: "1" } });
  for (const s of [app.stdout, app.stderr]) s.on("data", (d) => (errors += d));
  const bar = await page(9333, "bar.html"); await wait(4000); console.log(name, await bar("prefs.version"), await bar("prefs.provider"));
  execFileSync("open", ["-a", "Calculator"]); await wait(6000); const [x, y] = (process.env.AT || "2400,500").split(","); console.log("move", script(`tell application "System Events" to set position of window 1 of process "Calculator" to {${x}, ${y}}`)); await wait(1000);
  console.log("window", script('tell application "System Events" to get {position, size} of window 1 of process "Calculator"'), "| starts with", shows());
  let good = 0, n = 0;
  for (let i = 0; i < +times; i++) for (const key of (process.env.KEYS || "8,5,2,7,9,4").split(",")) {
    await bar('sky.send("stop");1').catch(() => {}); await wait(1500);
    script('tell application "Calculator" to activate', "delay 0.5", 'tell application "System Events" to key code 53', "delay 0.3", 'tell application "System Events" to key code 53'); await wait(700); const before = shows();
    await bar("closeSheet();closeSettings?.();show('idle');1"); const t = Date.now(); await bar(`input.focus();input.value=${JSON.stringify(`Click the ${key} button in Calculator`)};$("command").requestSubmit();1`);
    let last = "", seen = 0; const end = Date.now() + 600000; while (Date.now() < end) { await wait(200); const now = await bar(`JSON.stringify([mode, said, $("sheet").hidden ? "" : $("sheet").innerText.slice(0,160)])`); if (now !== last) seen++; last = now; const [mode] = JSON.parse(now); if ((seen > 1 && ["idle", "done", "paused"].includes(mode)) || mode === "waiting") break; }
    await wait(500); const after = shows(); const ok = after === key; n++; good += ok;
    console.log(ok ? "GOOD" : "MISS", key, "|", before, "->", after, "|", Math.round((Date.now() - t) / 1000) + " s |", JSON.parse(last || "[]").filter(Boolean).join(" / ").replace(/\n+/g, " ").slice(0, 170));
    try { execFileSync("screencapture", ["-x", "-D", "2", path.join(out, `${key}-${i}.png`)], { timeout: 20000 }); } catch {}
  }
  console.log("SUM", name, good, "of", n); console.log(errors.split("\n").filter((l) => /AIM|TypeError|Uncaught|Unhandled/.test(l)).slice(0, 30).join("\n")); app.kill(); process.exit(0);
})().catch((e) => { console.log("FAIL", e.message); process.exit(1); });
