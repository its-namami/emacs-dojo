// Plays every lesson in the desktop app with real key presses from the operating
// system, not simulated browser events. Takes over the keyboard while it runs.
//
//   npm run test:desktop                     the built app, current keyboard layout
//   LAYOUT="us colemak_dh" npm run ...       Linux: switch the layout first
//   LAYOUT=colemak npm run ...               Mac: select Colemak first
//   APP=path/to/binary node tests/desktop.mjs  a packaged app
import { execFileSync, spawn } from "node:child_process";
import { readFileSync, mkdirSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { _electron } from "playwright";
import { createServer } from "vite";

const { platform } = process;
const layout = process.env.LAYOUT;
if (layout && platform === "linux") execFileSync("setxkbmap", layout.split(" "));
if (layout && platform === "darwin") execFileSync("swift", ["tests/select-colemak.swift"], { stdio: "inherit" });

// Reuse the lesson data the app itself uses.
const vite = await createServer({ server: { middlewareMode: true }, logLevel: "error", optimizeDeps: { noDiscovery: true } });
const { lessons, solutionKeys } = await vite.ssrLoadModule("/src/lessons.ts");
await vite.close();

// xdotool turns the name F4 into Alt+F4, hence the key codes.
const NAMES = {
  linux: { SPC: "space", RET: "Return", DEL: "BackSpace", ESC: "Escape", "<f3>": "69", "<f4>": "70", ".": "period", "-": "minus", "/": "slash", "%": "percent", "!": "exclam", TAB: "Tab", "<": "less", ">": "greater", "@": "at" },
  darwin: { SPC: 49, RET: 36, DEL: 51, ESC: 53, "<f3>": 99, "<f4>": 118, ".": 47, "-": 27, "/": 44, "%": [23], "!": [18], TAB: 48, "<": [43], ">": [47], "@": [19] },
  win32: { SPC: " ", RET: "{ENTER}", DEL: "{BACKSPACE}", ESC: "{ESC}", "%": "{%}", TAB: "{TAB}", "<f3>": "{F3}", "<f4>": "{F4}" },
}[platform];
// Positions on a US keyboard.
const MAC_CODES = { a: 0, s: 1, d: 2, f: 3, h: 4, g: 5, z: 6, x: 7, c: 8, v: 9, b: 11, q: 12, w: 13, e: 14, r: 15, y: 16, t: 17, o: 31, u: 32, i: 34, p: 35, l: 37, j: 38, k: 40, n: 45, m: 46, 0: 29, 1: 18, 2: 19, 3: 20, 9: 25 };
// System Events presses positions, so on Colemak the letters are somewhere else.
if (platform === "darwin" && layout === "colemak") {
  const positions = { f: "e", p: "r", g: "t", j: "y", l: "u", u: "i", y: "o", r: "s", s: "d", t: "f", d: "g", n: "j", e: "k", i: "l", k: "n" };
  const qwerty = { ...MAC_CODES };
  for (const [letter, position] of Object.entries(positions)) MAC_CODES[letter] = qwerty[position];
  MAC_CODES.o = 41;
}

let shell;
/** Presses one key given by its Emacs name. */
function press(key) {
  const [, mods, base] = key.match(/^((?:[CM]-)*)(.+)$/);
  const ctrl = mods.includes("C-");
  const alt = mods.includes("M-");
  if (platform === "linux") {
    const combo = [ctrl && "ctrl", alt && "alt", NAMES[base] ?? base].filter(Boolean).join("+");
    execFileSync("xdotool", ["key", "--clearmodifiers", combo]);
  } else if (platform === "darwin") {
    const name = NAMES[base] ?? MAC_CODES[base];
    const held = [ctrl && "control down", alt && "option down", Array.isArray(name) && "shift down"].filter(Boolean);
    const using = held.length ? ` using {${held.join(", ")}}` : "";
    execFileSync("osascript", ["-e", `tell application "System Events" to key code ${[name].flat()[0]}${using}`]);
  } else {
    shell ??= spawn("powershell", ["-NoProfile", "-Command", "-"], { stdio: ["pipe", "inherit", "inherit"] });
    const name = NAMES[base] ?? base;
    shell.stdin.write(`Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${ctrl ? "^" : ""}${alt ? "%" : ""}${name}')\n`);
  }
}

const app = await _electron.launch({ args: [...(platform === "linux" ? ["--no-sandbox"] : []), "."], ...(process.env.APP ? { executablePath: process.env.APP, args: platform === "linux" ? ["--no-sandbox"] : [] } : {}) });
const page = await app.firstWindow();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
await page.evaluate(() => localStorage.clear());
await page.reload();
await app.evaluate(({ BrowserWindow, app }) => {
  app.focus({ steal: true });
  BrowserWindow.getAllWindows()[0].focus();
});
await sleep(1000);

/** Sends a key and waits until the app has seen it. */
async function send(key) {
  await page.evaluate(() => {
    window.seen = false;
    window.lastEvent = null;
    window.addEventListener("keydown", (event) => {
      if (["Control", "Alt", "Shift", "Meta"].includes(event.key)) return;
      window.lastEvent = `${event.key} (${event.code})`;
      window.seen = true;
    }, { capture: true });
  });
  press(key);
  await page.waitForFunction(() => window.seen, null, { timeout: 8000 }).catch(() => {
    throw new Error(`${key} never reached the app`);
  });
}

mkdirSync("release", { recursive: true });
let failed = 0;
const first = Number(process.env.FROM ?? 1) - 1;
if (first) {
  await page.evaluate((id) => localStorage.setItem("emacs-dojo", JSON.stringify({ current: id, done: [] })), lessons[first].id);
  await page.reload();
}
for (const [index, lesson] of lessons.entries()) {
  if (index < first) continue;
  const keys = lesson.steps.flatMap((step) => solutionKeys(step.solution));
  try {
    for (const key of keys) await send(key);
    await page.waitForSelector("#next:not(:disabled)", { timeout: 2000 });
    console.log(`ok    ${lesson.id}`);
  } catch (error) {
    failed++;
    const state = await page.evaluate(() => [window.lastEvent, document.getElementById("keylog").textContent, document.getElementById("buffer").innerText].join(" | "));
    console.log(`FAIL  ${lesson.id}: ${error.message.split("\n")[0]}\n      ${state}`);
    await page.screenshot({ path: `release/fail-${lesson.id}.png` });
  }
  if (index + 1 < lessons.length) {
    if (await page.isEnabled("#next")) await send("RET");
    else for (const key of ["C-g", "C-c", "n"]) await send(key);
    await page.waitForFunction((title) => document.getElementById("title").textContent === title, lessons[index + 1].title);
  }
}
const version = JSON.parse(readFileSync("package.json", "utf8")).version;
console.log(`\nEmacs Dojo ${version} on ${platform}${layout ? ` (${layout})` : ""}: ${lessons.length - failed} of ${lessons.length} lessons solved`);
if (errors.length) console.log("Page errors:", errors);
shell?.kill();
await app.close();
process.exit(failed || errors.length ? 1 : 0);
