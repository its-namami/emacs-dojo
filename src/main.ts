import "@fontsource-variable/jetbrains-mono";
import { drawWindows } from "./buffer-view";
import { KeyReader } from "./keys";
import { lessons, solutionKeys, type Lesson } from "./lessons";
import { browserKeys, canLockKeys, isDesktop, isMac, keyboard, markKeyHelp } from "./platform";
import { progress } from "./progress";
import { Session } from "./session";
import "./style.css";

const CHECK_KEYS = ["C-f", "C-n", "C-w", "C-t", "C-SPC", "C-@", "C-/", "M-f", "M-u", "M-<", "M-DEL", "M-x", "M-%", "<f3>", "<f4>"];

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const buffer = $("buffer");
const nextButton = $<HTMLButtonElement>("next");
const lessonsPanel = $("lessons-panel");
const keyboardPanel = $("keyboard-panel");

const reader = new KeyReader(isMac);
let lessonIndex = progress.currentIndex;
let hintCount = 0;
let session: Session;

const appBindings: Record<string, () => void> = {
  "C-c n": () => openLesson(lessonIndex + 1),
  "C-c p": () => openLesson(lessonIndex - 1),
  "C-c r": () => openLesson(lessonIndex),
  "C-c h": showHint,
  "C-c k": () => openPanel(keyboardPanel),
  "C-c l": () => openPanel(lessonsPanel),
};

// --- Lesson ---------------------------------------------------------------

function openLesson(index: number): void {
  if (index < 0 || index >= lessons.length) return;
  lessonIndex = index;
  hintCount = 0;
  const lesson = lessons[index];
  session = new Session(lesson, appBindings);
  progress.open(lesson.id);

  $("group").textContent = `${lesson.group}, lesson ${index + 1} of ${lessons.length}`;
  $("title").textContent = lesson.title;
  $("explanation").replaceChildren(...withKeys(lesson.explanation));
  $("keys").replaceChildren(
    ...lesson.keys.map(({ key, does }) => element("li", {}, element("kbd", {}, key), ` ${does}`)),
  );
  $("keylog").textContent = "";
  $<HTMLButtonElement>("previous").disabled = index === 0;
  say("");
  draw();
  buffer.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function pressInLesson(key: string): void {
  if (session.done || isLocked()) {
    // The text stays as it is; only app keys and Enter still work.
    if (key === "RET") return goOn();
    if (key !== "C-c" && !session.emacs.echo.endsWith("-")) return;
  }
  const { stepIndex } = session;
  const wasDone = session.done;
  const current = session;
  const command = session.press(key);
  if (session !== current) return; // The key opened another lesson.

  if (session.done && !wasDone) {
    progress.complete(session.lesson.id);
    const { keyCount, par } = session;
    const best = keyCount <= par ? `${keyCount} keys. That is as short as it gets.` : `${keyCount} keys. It can be done in ${par}.`;
    say(`${session.lesson.success} ${best}`, "success");
  } else if (session.stepIndex > stepIndex) {
    say("Good. Next step.", "success");
  } else if (session.missing.length > 0) {
    const keys = session.lesson.keys.map((item) => `\`${item.key}\``).join(" and ") || "the keys from the hint";
    say(`That is the right result. Now start over and get there with ${keys}.`, "nudge");
  } else if (/^(M-)?<(left|right|up|down|home|end|prior|next)>$/.test(key)) {
    say("Arrow keys are off in the dojo.", "nudge");
  }

  const label = key.replace(/^<f(\d)>$/, "F$1");
  $("keylog").textContent = command ? `${label}  ${command}` : label;
  draw();
}

function goOn(): void {
  if (!session.done && !isLocked()) return;
  if (lessonIndex + 1 < lessons.length) openLesson(lessonIndex + 1);
  else openPanel(lessonsPanel);
}

function showHint(): void {
  const { hints } = session.lesson;
  const hint = hints[hintCount % hints.length];
  hintCount++;
  say(hint, "hint");
}

function say(message: string, kind = ""): void {
  $("feedback").className = `feedback ${kind}`;
  $("feedback").replaceChildren(...withKeys(message));
  if (message) $("feedback").scrollIntoView({ block: "nearest" });
}

// --- Drawing --------------------------------------------------------------

function draw(): void {
  const { emacs, lesson, done, stepIndex } = session;
  drawWindows(buffer, emacs, session.target);
  $("frame").classList.toggle("done", done);

  drawEcho();

  $("steps").replaceChildren(
    ...lesson.steps.map(({ task }, index) => {
      const state = index < stepIndex ? "done" : index === stepIndex ? "current" : "later";
      return element("li", { class: state, ...(state === "current" ? { "aria-current": "step" } : {}) }, ...withKeys(task));
    }),
  );

  const last = lessonIndex === lessons.length - 1;
  const skip = isLocked();
  nextButton.disabled = !done && !skip;
  nextButton.classList.toggle("primary", !skip);
  nextButton.replaceChildren(
    ...(done || skip
      ? [last ? "All lessons " : skip ? "Skip lesson " : "Next lesson ", element("kbd", {}, "RET")]
      : ["Not solved yet"]),
  );
  $("progress").textContent = `${progress.count} of ${lessons.length} done`;
  drawLock();
  drawNotice();
}

/** Shows messages and questions. A question has its own cursor. */
function drawEcho(): void {
  const { echo, prompt } = session.emacs;
  $("echo").replaceChildren(echo);
  if (prompt && !echo.endsWith("-")) $("echo").append(element("span", { class: "point" }, " "), ` ${prompt.note}`);
}

/** Keys the browser keeps for itself right now. In full screen we get them all. */
const keptKeys = () => (document.fullscreenElement ? [] : Object.keys(browserKeys));

/** The ones among them that this lesson needs. */
function blockedKeys(lesson: Lesson): string[] {
  const needed = lesson.steps.flatMap((step) => solutionKeys(step.solution));
  return keptKeys().filter((key) => needed.includes(key));
}

const isLocked = () => !session.done && blockedKeys(session.lesson).length > 0;

function drawLock(): void {
  const blocked = blockedKeys(session.lesson);
  const locked = isLocked();
  $("lock").hidden = !locked;
  $("frame").classList.toggle("locked", locked);
  if (!locked) return;
  const keys = blocked.map((key) => `\`${key}\``).join(" and ");
  const effects = blocked.map((key) => `\`${key}\` ${browserKeys[key]}`).join(" and ");
  $("lock-title").replaceChildren(...withKeys(`Uh-oh, ${keys} ${blocked.length > 1 ? "are" : "is"} blocked`));
  $("lock-reason").replaceChildren(...withKeys(`In this browser, ${effects}, so the dojo cannot use it. ${canLockKeys ? "Full screen gives us every key." : "The desktop app gets every key."}`));
}

function drawNotice(): void {
  const needsMark = session.lesson.steps.some((step) => solutionKeys(step.solution).includes("C-SPC"));
  $("notice").replaceChildren(...withKeys(markKeyHelp.replace(/C-(SPC|@|2)/g, "`$&`")));
  $("notice").hidden = !needsMark || isLocked();
}

/** In full screen, Chromium can pass every key to the page. */
async function enterFullScreen(): Promise<void> {
  try {
    await document.documentElement.requestFullscreen();
    await keyboard?.lock?.();
  } catch {
    if (document.fullscreenElement) await document.exitFullscreen();
    say("The browser did not allow full screen.", "nudge");
  }
}

function element(tag: string, attributes: Record<string, string> = {}, ...children: (string | Node)[]): HTMLElement {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

/** Turns `C-f` in backticks into a keycap. */
function withKeys(text: string): (string | Node)[] {
  return text.split("`").map((part, index) => (index % 2 ? element("kbd", {}, part) : part));
}

// --- Panels ---------------------------------------------------------------

const openPanelElement = () => [lessonsPanel, keyboardPanel].find((panel) => !panel.hidden);

function openPanel(panel: HTMLElement): void {
  closePanel();
  if (panel === lessonsPanel) drawLessonList();
  else drawKeyboardCheck();
  panel.hidden = false;
  panel.querySelector<HTMLElement>(".current")?.focus();
}

function closePanel(): void {
  const panel = openPanelElement();
  if (!panel) return;
  panel.hidden = true;
  buffer.focus({ preventScroll: true });
}

function drawLessonList(): void {
  const groups = [...new Set(lessons.map((lesson) => lesson.group))];
  $("lesson-list").replaceChildren(
    ...groups.map((group) => {
      const items = lessons.flatMap((lesson, index) => {
        if (lesson.group !== group) return [];
        const done = progress.isDone(lesson.id);
        const locked = !done && blockedKeys(lesson).length > 0;
        const state = done ? "done" : locked ? "locked" : "";
        const button = element(
          "button",
          { class: `${index === lessonIndex ? "current" : ""} ${state}`, "aria-label": `${lesson.title}${state && `, ${state}`}` },
          element("span", { class: "number" }, String(index + 1)),
          lesson.title,
        );
        button.addEventListener("click", () => {
          closePanel();
          openLesson(index);
        });
        return [button];
      });
      return element("section", {}, element("h3", {}, group), ...items);
    }),
  );
}

function pressInLessonList(key: string): void {
  const items = [...lessonsPanel.querySelectorAll<HTMLElement>(".lesson-list button")];
  const focused = items.indexOf(document.activeElement as HTMLElement);
  const step = { "C-n": 1, "<down>": 1, "C-p": -1, "<up>": -1 }[key];
  if (step) items[(focused + step + items.length) % items.length].focus();
  else if (key === "RET") items[focused]?.click();
  else if (key === "C-g" || key === "ESC") closePanel();
}

function drawKeyboardCheck(): void {
  const kept = keptKeys();
  $("check-keys").replaceChildren(
    ...CHECK_KEYS.map((key) => {
      const label = key.replace(/^<f(\d)>$/, "F$1");
      if (!kept.includes(key)) return element("li", { "data-key": key }, label);
      return element("li", { class: "locked", "aria-label": `${key}, blocked: ${browserKeys[key]}` }, label);
    }),
  );
  $("check-last").textContent = "Waiting for a key";
  $("check-locked").hidden = kept.length === 0;
  $("check-effects").replaceChildren(
    ...withKeys(`Do not press the locked keys here: ${kept.map((key) => `\`${key}\` ${browserKeys[key]}`).join(", ")}.`),
  );
  $("check-help").textContent = `${markKeyHelp} C-@ is Ctrl+Shift+2 on a US keyboard.`;
}

function pressInKeyboardCheck(key: string): void {
  if (key === "C-g") return closePanel();
  $("check-last").textContent = `Received ${key.replace(/^<f(\d)>$/, "F$1")}`;
  keyboardPanel.querySelector(`[data-key="${CSS.escape(key)}"]`)?.classList.add("received");
}

// --- Events ---------------------------------------------------------------

window.addEventListener(
  "keydown",
  (event) => {
    // Browser tools such as Ctrl+Shift+I, and zooming.
    if (event.ctrlKey && event.shiftKey && /^Key/.test(event.code)) return;
    if (event.ctrlKey && ["+", "=", "-", "0"].includes(event.key) && !event.shiftKey) return;
    const key = reader.read(event);
    // Tab moves between buttons and links, and Enter or Space press the focused one.
    const onButton = event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement;
    const completing = key === "TAB" && session.emacs.prompt && !openPanelElement();
    if (!key || (key.endsWith("TAB") && !completing) || (onButton && (key === "RET" || key === "SPC"))) return;
    if (/^<f\d+>$/.test(key) && key !== "<f3>" && key !== "<f4>") return;

    event.preventDefault();
    event.stopPropagation();
    if (!lessonsPanel.hidden) pressInLessonList(key);
    else if (!keyboardPanel.hidden) pressInKeyboardCheck(key);
    // Holding Enter must not run through several lessons.
    else if (!(event.repeat && key === "RET")) pressInLesson(key);
  },
  { capture: true },
);

// Clicking a button must not take the keyboard away from the buffer.
window.addEventListener("mousedown", (event) => event.preventDefault());
window.addEventListener("focus", () => void reader.refresh(keyboard));
document.addEventListener("fullscreenchange", () => {
  draw();
  if (openPanelElement() === keyboardPanel) drawKeyboardCheck();
  if (openPanelElement() === lessonsPanel) drawLessonList();
});

// Full screen is the shortest way to every key. Without it, the desktop app is.
document.querySelectorAll<HTMLElement>("[data-unlock]").forEach((button) => {
  button.hidden = !canLockKeys;
  button.addEventListener("click", () => void enterFullScreen());
});
document.querySelectorAll("[data-app]").forEach((link) => link.classList.toggle("primary", !canLockKeys));

nextButton.addEventListener("click", goOn);
$("hint").addEventListener("click", showHint);
$("reset").addEventListener("click", () => openLesson(lessonIndex));
$("previous").addEventListener("click", () => openLesson(lessonIndex - 1));
$("open-lessons").addEventListener("click", () => openPanel(lessonsPanel));
$("open-keyboard").addEventListener("click", () => openPanel(keyboardPanel));
document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", closePanel));

if (isDesktop) document.title = "Emacs Dojo";
void reader.refresh(keyboard);
openLesson(lessonIndex);
