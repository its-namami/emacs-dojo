import { basicSetup } from "codemirror";
import { EditorState, StateEffect, StateField, Transaction } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, undo } from "@codemirror/commands";
import { openSearchPanel, searchKeymap } from "@codemirror/search";
import { lessons, type Lesson, type ValidationContext } from "./lessons";
import "./style.css";

const progressKey = "emacs-dojo-progress";
const savedProgress = Number.parseInt(localStorage.getItem(progressKey) ?? "0", 10);
let lessonIndex = Number.isFinite(savedProgress) ? Math.min(Math.max(savedProgress, 0), lessons.length - 1) : 0;
let view: EditorView | undefined;
let mark: number | undefined;
let metaPending = false;
let metaTimer: number | undefined;
let attemptHistory: string[] = [];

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

function keyName(event: KeyboardEvent): string {
  if (event.key === " ") return "Space";
  return event.key.length === 1 ? event.key.toLowerCase() : event.key;
}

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
  const key = keyName(event);
  const meta = event.altKey || metaPending;
  const ctrl = event.ctrlKey;
  if (!ctrl && !event.altKey && metaPending) metaPending = false;
  const { state } = viewInstance;
  const { head } = state.selection.main;
  const line = state.doc.lineAt(head);
  const text = state.doc.toString();
  const extend = mark !== undefined && state.selection.main.from !== state.selection.main.to;
  let handled = true;
  let command = "";

  if (ctrl && key === "f") { move(viewInstance, head + 1, extend); command = "C-f"; }
  else if (ctrl && key === "b") { move(viewInstance, head - 1, extend); command = "C-b"; }
  else if (ctrl && key === "n") { move(viewInstance, Math.min(state.doc.length, head + line.length + 1), extend); command = "C-n"; }
  else if (ctrl && key === "p") { move(viewInstance, Math.max(0, head - (state.doc.lineAt(head).number > 1 ? state.doc.lineAt(head - 1).length + 1 : 0)), extend); command = "C-p"; }
  else if (ctrl && key === "a") { move(viewInstance, line.from, extend); command = "C-a"; }
  else if (ctrl && key === "e") { move(viewInstance, line.to, extend); command = "C-e"; }
  else if (meta && key === "f") { move(viewInstance, wordForward(text, head), extend); command = "M-f"; }
  else if (meta && key === "b") { move(viewInstance, wordBackward(text, head), extend); command = "M-b"; }
  else if (ctrl && key === "v") { move(viewInstance, Math.min(state.doc.length, head + Math.max(1, state.doc.lineAt(head).length)), extend); command = "C-v"; }
  else if (meta && key === "v") { move(viewInstance, Math.max(0, head - Math.max(1, state.doc.lineAt(head).length)), extend); command = "M-v"; }
  else if (meta && key === "<") { move(viewInstance, 0, extend); command = "M-<"; }
  else if (meta && key === ">") { move(viewInstance, state.doc.length, extend); command = "M->"; }
  else if (ctrl && key === "d") { if (head < state.doc.length) replaceSelection(viewInstance, head, head + 1, ""); command = "C-d"; }
  else if (ctrl && key === "k") { replaceSelection(viewInstance, head, line.to + (line.to < state.doc.length ? 1 : 0), ""); command = "C-k"; }
  else if (ctrl && key === "w") { const { from, to } = state.selection.main; if (from !== to) replaceSelection(viewInstance, from, to, ""); command = "C-w"; mark = undefined; }
  else if (ctrl && key === "y") { const killed = viewInstance.state.field(killRing); if (killed.length > 0) replaceSelection(viewInstance, head, head, killed); command = "C-y"; }
  else if (ctrl && key === "/") { undo(viewInstance); command = "C-/"; }
  else if (ctrl && event.code === "Space") { mark = head; viewInstance.dispatch({ selection: { anchor: head } }); command = "C-SPC"; }
  else if (meta && key === "u") { transformWord(viewInstance, (word) => word.toUpperCase()); command = "M-u"; }
  else if (meta && key === "l") { transformWord(viewInstance, (word) => word.toLowerCase()); command = "M-l"; }
  else if (meta && key === "c") { transformWord(viewInstance, (word) => word ? `${word[0]?.toUpperCase() ?? ""}${word.slice(1).toLowerCase()}` : word); command = "M-c"; }
  else if (ctrl && key === "s") { openSearchPanel(viewInstance); command = "C-s"; }
  else if (ctrl && key === "r") { openSearchPanel(viewInstance); command = "C-r"; }
  else handled = false;

  if (handled) {
    event.preventDefault();
    if (command) log(command);
  }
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
  const editor = document.querySelector<HTMLDivElement>("#editor");
  if (!editor) throw new Error("Editor root is missing");
  const state = EditorState.create({
    doc: lesson.buffer,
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
  view.focus();
}

function render(): void {
  const lesson = lessons[lessonIndex];
  app.innerHTML = `
    <header class="topbar">
      <div class="brand"><span class="brand-mark">⌘</span><span>Emacs Dojo</span></div>
      <div class="progress-wrap"><span>Lesson ${lessonIndex + 1} / ${lessons.length}</span><div class="progress-track"><div class="progress-value" style="width:${((lessonIndex + 1) / lessons.length) * 100}%"></div></div></div>
    </header>
    <main class="lesson-shell">
      <section class="lesson-copy">
        <p class="eyebrow">Practice ${String(lessonIndex + 1).padStart(2, "0")}</p>
        <h1>${lesson.title}</h1>
        <p class="explanation">${lesson.explanation}</p>
        <div class="task"><span class="task-label">Your task</span><strong>${lesson.task}</strong></div>
      </section>
      <section class="editor-card" aria-label="Emacs practice editor">
        <div class="editor-bar"><span class="dot"></span><span>scratch-buffer</span><span class="editor-state">live</span></div>
        <div id="editor"></div>
      </section>
      <div class="hints">${lesson.hints.map((hint) => `<span>${hint.replace(/(C-[^ ,]+|M-[^ ,]+)/g, "<kbd>$1</kbd>")}</span>`).join("")}</div>
      <div class="feedback" id="feedback" aria-live="polite"></div>
      <div class="actions"><button class="button secondary" id="reset">Reset</button><button class="button primary" id="next">Check & continue <span>→</span></button></div>
    </main>
  `;
  buildEditor(lesson);
  document.querySelector("#reset")?.addEventListener("click", () => render());
  document.querySelector("#next")?.addEventListener("click", checkLesson);
}

function checkLesson(): void {
  if (!view) return;
  const selection = view.state.selection.main;
  const context: ValidationContext = { text: view.state.doc.toString(), history: attemptHistory, selectionFrom: selection.from, selectionTo: selection.to };
  const feedback = document.querySelector<HTMLDivElement>("#feedback");
  if (lessons[lessonIndex].validate(context)) {
    if (feedback) { feedback.className = "feedback success"; feedback.textContent = lessons[lessonIndex].success; }
    if (lessonIndex < lessons.length - 1) {
      lessonIndex++;
      localStorage.setItem(progressKey, String(lessonIndex));
      window.setTimeout(render, 520);
    } else if (feedback) feedback.textContent = `${lessons[lessonIndex].success} You completed the dojo.`;
  } else if (feedback) {
    feedback.className = "feedback nudge";
    feedback.textContent = "Not quite yet. Try the keycap sequence, then check again.";
  }
}

render();
