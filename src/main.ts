import { basicSetup } from "codemirror";
import { EditorState, StateEffect, StateField, Transaction } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, redo, undo } from "@codemirror/commands";
import { openSearchPanel, searchKeymap } from "@codemirror/search";
import { lessons, type Lesson, type ValidationContext } from "./lessons";
import "./style.css";

const progressKey = "emacs-dojo-progress";
const completedKey = "emacs-dojo-completed";
const savedProgress = Number.parseInt(localStorage.getItem(progressKey) ?? "0", 10);
let lessonIndex = Number.isFinite(savedProgress) ? Math.min(Math.max(savedProgress, 0), lessons.length - 1) : 0;
let completed = new Set<number>(JSON.parse(localStorage.getItem(completedKey) ?? "[]") as number[]);
let view: EditorView | undefined;
let mark: number | undefined;
let metaPending = false;
let metaTimer: number | undefined;
let attemptHistory: string[] = [];
let lastWasUndo = false;

const app = document.querySelector<HTMLDivElement>("#app") ?? (() => { throw new Error("App root is missing"); })();

const commandLog = StateEffect.define<string>();
const commandHistory = StateField.define<string[]>({
  create: () => [],
  update(value, transaction) {
    let next = value;
    for (const effect of transaction.effects) if (effect.is(commandLog)) next = [...next, effect.value];
    return next;
  }
});

function log(name: string): void {
  attemptHistory.push(name);
  view?.dispatch({ effects: commandLog.of(name) });
}

function move(viewInstance: EditorView, position: number, extend = false): void {
  const current = viewInstance.state.selection.main;
  const anchor = extend && mark !== undefined ? mark : current.head;
  viewInstance.dispatch({ selection: { anchor, head: Math.max(0, Math.min(position, viewInstance.state.doc.length)) }, scrollIntoView: true });
}

function wordForward(text: string, position: number): number {
  let index = position;
  while (index < text.length && /\s/.test(text[index] ?? "")) index++;
  while (index < text.length && !/\s/.test(text[index] ?? "")) index++;
  return index;
}

function wordBackward(text: string, position: number): number {
  let index = position;
  while (index > 0 && /\s/.test(text[index - 1] ?? "")) index--;
  while (index > 0 && !/\s/.test(text[index - 1] ?? "")) index--;
  return index;
}

function moveLine(viewInstance: EditorView, direction: number, extend: boolean): void {
  const state = viewInstance.state;
  const current = state.doc.lineAt(state.selection.main.head);
  const targetNumber = Math.min(state.doc.lines, Math.max(1, current.number + direction));
  const target = state.doc.line(targetNumber);
  const column = state.selection.main.head - current.from;
  move(viewInstance, target.from + Math.min(column, target.length), extend);
}

function replaceSelection(viewInstance: EditorView, from: number, to: number, insert: string): void {
  viewInstance.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, scrollIntoView: true });
}

function transformWord(viewInstance: EditorView, transform: (word: string) => string): void {
  const { state } = viewInstance;
  const { from, to } = state.selection.main;
  const start = from === to ? wordBackward(state.doc.toString(), from) : from;
  const end = from === to ? wordForward(state.doc.toString(), from) : to;
  replaceSelection(viewInstance, start, end, transform(state.sliceDoc(start, end)));
}

function handleCommand(viewInstance: EditorView, event: KeyboardEvent): boolean {
  if (event.key === "Escape") {
    metaPending = !metaPending;
    if (metaTimer !== undefined) window.clearTimeout(metaTimer);
    if (metaPending) metaTimer = window.setTimeout(() => { metaPending = false; }, 1200);
    event.preventDefault();
    return true;
  }
  const code = event.code;
  const meta = event.altKey || metaPending;
  const ctrl = event.ctrlKey;
  if (!ctrl && !event.altKey && metaPending) metaPending = false;
  const { state } = viewInstance;
  const { head } = state.selection.main;
  const line = state.doc.lineAt(head);
  const text = state.doc.toString();
  const extend = mark !== undefined;
  let handled = true;
  let command = "";

  if (ctrl && code === "KeyF") { move(viewInstance, head + 1, extend); command = "C-f"; }
  else if (ctrl && code === "KeyB") { move(viewInstance, head - 1, extend); command = "C-b"; }
  else if (ctrl && code === "KeyN") { moveLine(viewInstance, 1, extend); command = "C-n"; }
  else if (ctrl && code === "KeyP") { moveLine(viewInstance, -1, extend); command = "C-p"; }
  else if (ctrl && code === "KeyA") { move(viewInstance, line.from, extend); command = "C-a"; }
  else if (ctrl && code === "KeyE") { move(viewInstance, line.to, extend); command = "C-e"; }
  else if (meta && code === "KeyF") { move(viewInstance, wordForward(text, head), extend); command = "M-f"; }
  else if (meta && code === "KeyB") { move(viewInstance, wordBackward(text, head), extend); command = "M-b"; }
  else if (ctrl && code === "KeyV") { move(viewInstance, Math.min(state.doc.length, head + Math.max(1, state.doc.lineAt(head).length)), extend); command = "C-v"; }
  else if (meta && code === "KeyV") { move(viewInstance, Math.max(0, head - Math.max(1, state.doc.lineAt(head).length)), extend); command = "M-v"; }
  else if (meta && event.shiftKey && code === "Comma") { move(viewInstance, 0, extend); command = "M-<"; }
  else if (meta && event.shiftKey && code === "Period") { move(viewInstance, state.doc.length, extend); command = "M->"; }
  else if (ctrl && code === "KeyD") { if (head < state.doc.length) replaceSelection(viewInstance, head, head + 1, ""); command = "C-d"; }
  else if (ctrl && code === "KeyK") { replaceSelection(viewInstance, head, line.to + (line.to < state.doc.length ? 1 : 0), ""); command = "C-k"; }
  else if (ctrl && code === "KeyW") { const { from, to } = state.selection.main; if (from !== to) replaceSelection(viewInstance, from, to, ""); command = "C-w"; mark = undefined; }
  else if (ctrl && code === "KeyY") { const killed = viewInstance.state.field(killRing); if (killed.length > 0) replaceSelection(viewInstance, head, head, killed); command = "C-y"; }
  else if (ctrl && event.code === "Slash") { if (lastWasUndo) redo(viewInstance); else undo(viewInstance); lastWasUndo = true; command = "C-/"; }
  else if (ctrl && event.code === "Space") { mark = head; viewInstance.dispatch({ selection: { anchor: head } }); command = "C-SPC"; }
  else if (meta && code === "KeyU") { transformWord(viewInstance, (word) => word.toUpperCase()); command = "M-u"; }
  else if (meta && code === "KeyL") { transformWord(viewInstance, (word) => word.toLowerCase()); command = "M-l"; }
  else if (meta && code === "KeyC") { transformWord(viewInstance, (word) => word ? `${word[0]?.toUpperCase() ?? ""}${word.slice(1).toLowerCase()}` : word); command = "M-c"; }
  else if (ctrl && code === "KeyS") { openSearchPanel(viewInstance); command = "C-s"; }
  else if (ctrl && code === "KeyR") { openSearchPanel(viewInstance); command = "C-r"; }
  else handled = false;

  if (handled) {
    event.preventDefault();
    if (command && command !== "C-/") lastWasUndo = false;
    if (command) {
      log(command);
      updateFeedback();
    }
  }
  else lastWasUndo = false;
  return handled;
}

const killRing = StateField.define<string>({
  create: () => "",
  update(value, transaction: Transaction) {
    transaction.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
      if (fromA !== toA && inserted.length === 0) value = transaction.startState.sliceDoc(fromA, toA);
    });
    return value;
  }
});

function buildEditor(lesson: Lesson): void {
  view?.destroy();
  mark = undefined;
  metaPending = false;
  attemptHistory = [];
  lastWasUndo = false;
  const editor = document.querySelector<HTMLDivElement>("#editor");
  if (!editor) throw new Error("Editor root is missing");
  const state = EditorState.create({
    doc: lesson.buffer,
    selection: { anchor: Math.min(lesson.initialCursor ?? 0, lesson.buffer.length) },
    extensions: [
      basicSetup, history(), commandHistory, killRing,
      keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
      EditorView.domEventHandlers({
        keydown: (event, viewInstance) => handleCommand(viewInstance, event),
        blur: () => { metaPending = false; }
      }),
      EditorView.theme({
        "&": { backgroundColor: "#101419", color: "#e7ece8", height: "100%" },
        ".cm-content": { caretColor: "#86d39b", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "1rem", padding: "24px 26px", minHeight: "170px" },
        ".cm-cursor, .cm-dropCursor": { borderLeftColor: "#86d39b" },
        ".cm-selectionBackground, ::selection": { backgroundColor: "#315b4a !important" },
        ".cm-gutters": { display: "none" },
        ".cm-scroller": { overflow: "auto" }
      })
    ]
  });
  view = new EditorView({ state, parent: editor });
  requestAnimationFrame(() => view?.focus());
}

function render(): void {
  const lesson = lessons[lessonIndex];
  app.innerHTML = `
    <header class="topbar">
      <div class="brand"><span class="brand-mark">⌘</span><span>Emacs Dojo</span></div>
      <div class="header-tools"><button class="button secondary" id="lessons-toggle" aria-expanded="false">Lessons</button><div class="progress-wrap"><span>Lesson ${lessonIndex + 1} / ${lessons.length}</span><div class="progress-track"><div class="progress-value" style="width:${((lessonIndex + 1) / lessons.length) * 100}%"></div></div></div></div>
      <div class="lesson-picker" id="lesson-picker" hidden>
        ${lessons.map((item, index) => `<button class="lesson-item ${index === lessonIndex ? "current" : ""}" data-lesson="${index}"><span>${String(index + 1).padStart(2, "0")}</span>${item.title}<b>${completed.has(index) ? "✓" : ""}</b></button>`).join("")}
      </div>
    </header>
    <main class="lesson-shell">
      <section class="lesson-copy">
        <p class="eyebrow">Practice ${String(lessonIndex + 1).padStart(2, "0")}</p>
        <h1>${lesson.title}</h1>
        <p class="explanation">${lesson.explanation}</p>
        <div class="task"><span class="task-label">Your task</span><strong>${lesson.task}</strong></div>
      </section>
      <section class="editor-card" aria-label="Emacs practice editor">
        <div class="editor-bar"><span class="dot"></span><span>scratch-buffer</span><span class="editor-state">emacs mode</span></div>
        <div id="editor"></div>
      </section>
      <div class="hints">${lesson.hints.map((hint) => `<span>${hint.replace(/(C-[^ ,]+|M-[^ ,]+)/g, "<kbd>$1</kbd>")}</span>`).join("")}</div>
      <div class="feedback" id="feedback" aria-live="polite"></div>
      <div class="actions">
        <span class="action-center"><button class="button secondary" id="reset">Reset</button><span class="primary-hint">⌘↵ / Ctrl↵ <span id="shortcut-action">to check</span></span></span>
        <button class="button primary" id="next">${completed.has(lessonIndex) ? "Next lesson" : "Check answer"} <span>→</span></button>
      </div>
      <div class="lesson-nav"><button class="button secondary" id="previous" ${lessonIndex === 0 ? "disabled" : ""}>← Previous lesson</button><button class="button secondary" id="next-lesson" ${lessonIndex === lessons.length - 1 ? "disabled" : ""}>Next lesson →</button></div>
    </main>
  `;
  buildEditor(lesson);
  document.querySelector("#reset")?.addEventListener("click", () => render());
  document.querySelector("#next")?.addEventListener("click", primaryAction);
  document.querySelector("#previous")?.addEventListener("click", () => navigate(lessonIndex - 1));
  document.querySelector("#next-lesson")?.addEventListener("click", () => navigate(lessonIndex + 1));
  document.querySelector("#lessons-toggle")?.addEventListener("click", togglePicker);
  document.querySelectorAll<HTMLButtonElement>("[data-lesson]").forEach((item) => item.addEventListener("click", () => {
    navigate(Number(item.dataset.lesson));
  }));
  document.removeEventListener("keydown", handleGlobalKeydown);
  document.addEventListener("keydown", handleGlobalKeydown);
}

function checkLesson(): void {
  if (!view) return;
  const selection = view.state.selection.main;
  const context: ValidationContext = { text: view.state.doc.toString(), history: attemptHistory, selectionFrom: selection.from, selectionTo: selection.to };
  const feedback = document.querySelector<HTMLDivElement>("#feedback");
  if (lessons[lessonIndex].validate(context)) {
    completed.add(lessonIndex);
    localStorage.setItem(completedKey, JSON.stringify([...completed]));
    if (feedback) { feedback.className = "feedback success"; feedback.textContent = lessons[lessonIndex].success; }
    renderPrimaryButton();
  } else if (feedback) {
    feedback.className = "feedback nudge";
    feedback.textContent = "Keep going: match the target state, then use the required Emacs command.";
  }
}

function updateFeedback(): void {
  if (!view || completed.has(lessonIndex)) return;
  const selection = view.state.selection.main;
  const context: ValidationContext = { text: view.state.doc.toString(), history: attemptHistory, selectionFrom: selection.from, selectionTo: selection.to };
  if (lessons[lessonIndex].validate(context)) {
    completed.add(lessonIndex);
    localStorage.setItem(completedKey, JSON.stringify([...completed]));
    const feedback = document.querySelector<HTMLDivElement>("#feedback");
    if (feedback) { feedback.className = "feedback success"; feedback.textContent = lessons[lessonIndex].success; }
    renderPrimaryButton();
  }
}

function renderPrimaryButton(): void {
  const button = document.querySelector<HTMLButtonElement>("#next");
  const hint = document.querySelector<HTMLSpanElement>("#shortcut-action");
  if (!button) return;
  button.innerHTML = "Next lesson <span>→</span>";
  if (hint) hint.textContent = "for next lesson";
}

function primaryAction(): void {
  if (completed.has(lessonIndex)) navigate(Math.min(lessonIndex + 1, lessons.length - 1));
  else checkLesson();
  requestAnimationFrame(() => view?.focus());
}

function navigate(index: number): void {
  lessonIndex = Math.min(Math.max(index, 0), lessons.length - 1);
  localStorage.setItem(progressKey, String(lessonIndex));
  render();
}

function togglePicker(): void {
  const picker = document.querySelector<HTMLDivElement>("#lesson-picker");
  const toggle = document.querySelector<HTMLButtonElement>("#lessons-toggle");
  if (!picker || !toggle) return;
  picker.hidden = !picker.hidden;
  toggle.setAttribute("aria-expanded", String(!picker.hidden));
}

function handleGlobalKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    const picker = document.querySelector<HTMLDivElement>("#lesson-picker");
    if (picker && !picker.hidden) {
      picker.hidden = true;
      document.querySelector("#lessons-toggle")?.setAttribute("aria-expanded", "false");
      requestAnimationFrame(() => view?.focus());
    }
  }
  if ((event.ctrlKey || event.metaKey) && event.code === "Enter") {
    event.preventDefault();
    primaryAction();
  }
}

render();
