import { basicSetup } from "codemirror";
import { EditorState, Prec, StateEffect, StateField, Transaction } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, isolateHistory, undo } from "@codemirror/commands";
import { lessons, type Lesson, type ValidationContext } from "./lessons";
import "./style.css";

const progressKey = "emacs-dojo-progress";
const completedKey = "emacs-dojo-completed";
const storedIndex = Number.parseInt(localStorage.getItem(progressKey) ?? "0", 10);
let lessonIndex = Number.isFinite(storedIndex) ? Math.min(Math.max(storedIndex, 0), lessons.length - 1) : 0;
let completed = new Set<number>(JSON.parse(localStorage.getItem(completedKey) ?? "[]") as number[]);
let view: EditorView | undefined;
let mark: number | undefined;
let metaPending = false;
let metaTimer: number | undefined;
let attemptHistory: string[] = [];
let hintIndex = 0;

type SearchSession = {
  direction: 1 | -1;
  originalAnchor: number;
  originalHead: number;
  position: number;
};
let searchSession: SearchSession | undefined;

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("App root is missing");
const appRoot = app;

const commandLog = StateEffect.define<string>();
const commandHistory = StateField.define<string[]>({
  create: () => [],
  update(value, transaction) {
    let next = value;
    for (const effect of transaction.effects) if (effect.is(commandLog)) next = [...next, effect.value];
    return next;
  }
});

const killRing = StateField.define<string>({
  create: () => "",
  update(value, transaction: Transaction) {
    transaction.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
      if (fromA !== toA && inserted.length === 0) value = transaction.startState.sliceDoc(fromA, toA);
    });
    return value;
  }
});

function log(name: string): void {
  attemptHistory.push(name);
  view?.dispatch({ effects: commandLog.of(name) });
}

function logicalKey(event: KeyboardEvent): string {
  return event.key.length === 1 ? event.key.toLowerCase() : event.key;
}

function move(viewInstance: EditorView, position: number, extending: boolean): void {
  const current = viewInstance.state.selection.main;
  const anchor = extending && mark !== undefined ? mark : current.head;
  viewInstance.dispatch({
    selection: { anchor, head: Math.max(0, Math.min(position, viewInstance.state.doc.length)) },
    scrollIntoView: true
  });
}

function moveLine(viewInstance: EditorView, direction: number, extending: boolean): void {
  const state = viewInstance.state;
  const current = state.doc.lineAt(state.selection.main.head);
  const target = state.doc.line(Math.min(state.doc.lines, Math.max(1, current.number + direction)));
  const column = state.selection.main.head - current.from;
  move(viewInstance, target.from + Math.min(column, target.length), extending);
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
  mark = undefined;
  viewInstance.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + insert.length },
    scrollIntoView: true,
    annotations: isolateHistory.of("full")
  });
}

function transformWord(viewInstance: EditorView, transform: (word: string) => string): void {
  const { state } = viewInstance;
  const { from, to } = state.selection.main;
  const start = from === to ? wordBackward(state.doc.toString(), from) : from;
  const end = from === to ? wordForward(state.doc.toString(), start) : to;
  replaceSelection(viewInstance, start, end, transform(state.sliceDoc(start, end)));
}

function searchMatch(viewInstance: EditorView, query: string, direction: 1 | -1): void {
  if (!searchSession || query.length === 0) return;
  const text = viewInstance.state.doc.toString();
  let from = searchSession.position;
  let start = -1;
  if (direction === 1) {
    start = text.indexOf(query, Math.max(0, from));
    if (start < 0) start = text.indexOf(query, 0);
  } else {
    start = text.lastIndexOf(query, Math.max(0, from - 1));
    if (start < 0) start = text.lastIndexOf(query);
  }
  if (start >= 0) {
    searchSession.position = direction === 1 ? start + query.length : start;
    viewInstance.dispatch({ selection: { anchor: start, head: start + query.length }, scrollIntoView: true });
  }
}

function closeSearch(restore: boolean): void {
  const session = searchSession;
  searchSession = undefined;
  document.querySelector("#search-minibuffer")?.remove();
  if (restore && view && session) view.dispatch({ selection: { anchor: session.originalAnchor, head: session.originalHead } });
  requestAnimationFrame(() => view?.focus());
}

function openSearch(viewInstance: EditorView, direction: 1 | -1): void {
  if (searchSession) {
    searchSession.direction = direction;
    const input = document.querySelector<HTMLInputElement>("#search-input");
    input?.focus();
    return;
  }
  const selection = viewInstance.state.selection.main;
  searchSession = { direction, originalAnchor: selection.anchor, originalHead: selection.head, position: direction === 1 ? selection.head : selection.head };
  const editorCard = document.querySelector<HTMLElement>(".editor-card");
  if (!editorCard) return;
  const row = document.createElement("div");
  row.id = "search-minibuffer";
  row.innerHTML = `<span>${direction === 1 ? "I-search:" : "I-search backward:"}</span><input id="search-input" aria-label="Incremental search" autocomplete="off" spellcheck="false" />`;
  editorCard.append(row);
  const input = row.querySelector<HTMLInputElement>("#search-input");
  input?.addEventListener("input", () => {
    if (searchSession && input) {
      searchSession.position = searchSession.direction === 1 ? selection.head : selection.head;
      searchMatch(viewInstance, input.value, searchSession.direction);
      updateFeedback();
    }
  });
  input?.addEventListener("keydown", (event) => {
    const key = logicalKey(event);
    if ((event.ctrlKey && key === "s") || (event.ctrlKey && key === "r")) {
      event.preventDefault();
      if (searchSession) {
        searchSession.direction = key === "s" ? 1 : -1;
        searchMatch(viewInstance, input?.value ?? "", searchSession.direction);
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      closeSearch(false);
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeSearch(true);
    }
  });
  input?.focus();
}

function handleCommand(viewInstance: EditorView, event: KeyboardEvent): boolean {
  if ((event.ctrlKey || event.metaKey) && event.code === "Enter") {
    event.preventDefault();
    primaryAction();
    return true;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    if (mark !== undefined) {
      metaPending = false;
      if (metaTimer !== undefined) window.clearTimeout(metaTimer);
      const head = viewInstance.state.selection.main.head;
      mark = undefined;
      viewInstance.dispatch({ selection: { anchor: head } });
    } else if (metaPending) {
      metaPending = false;
      if (metaTimer !== undefined) window.clearTimeout(metaTimer);
    } else {
      metaPending = true;
      metaTimer = window.setTimeout(() => { metaPending = false; }, 1200);
    }
    return true;
  }

  const key = logicalKey(event);
  const code = event.code;
  const ctrl = event.ctrlKey && !event.metaKey;
  const directMeta = event.altKey && ["KeyF", "KeyB", "KeyV", "KeyU", "KeyL", "KeyC", "Comma", "Period"].includes(code);
  const meta = metaPending || directMeta;
  const metaCode = directMeta ? code : `Key${key.toUpperCase()}`;
  if (metaPending && !meta) {
    metaPending = false;
    if (metaTimer !== undefined) window.clearTimeout(metaTimer);
    return false;
  }
  const { state } = viewInstance;
  const { head } = state.selection.main;
  const line = state.doc.lineAt(head);
  const text = state.doc.toString();
  const extending = mark !== undefined;
  let command = "";

  if (ctrl && key === "f") { move(viewInstance, head + 1, extending); command = "C-f"; }
  else if (ctrl && key === "b") { move(viewInstance, head - 1, extending); command = "C-b"; }
  else if (ctrl && key === "n") { moveLine(viewInstance, 1, extending); command = "C-n"; }
  else if (ctrl && key === "p") { moveLine(viewInstance, -1, extending); command = "C-p"; }
  else if (ctrl && key === "a") { move(viewInstance, line.from, extending); command = "C-a"; }
  else if (ctrl && key === "e") { move(viewInstance, line.to, extending); command = "C-e"; }
  else if (meta && metaCode === "KeyF") { move(viewInstance, wordForward(text, head), extending); command = "M-f"; }
  else if (meta && metaCode === "KeyB") { move(viewInstance, wordBackward(text, head), extending); command = "M-b"; }
  else if (ctrl && key === "v") { moveLine(viewInstance, 3, extending); command = "C-v"; }
  else if (meta && metaCode === "KeyV") { moveLine(viewInstance, -3, extending); command = "M-v"; }
  else if (meta && ((directMeta && event.shiftKey && metaCode === "Comma") || (metaPending && key === "<"))) { move(viewInstance, 0, extending); command = "M-<"; }
  else if (meta && ((directMeta && event.shiftKey && metaCode === "Period") || (metaPending && key === ">"))) { move(viewInstance, state.doc.length, extending); command = "M->"; }
  else if (ctrl && key === "d") {
    const { from, to } = state.selection.main;
    if (from !== to) replaceSelection(viewInstance, from, to, "");
    else if (head < state.doc.length) replaceSelection(viewInstance, head, head + 1, "");
    command = "C-d";
  }
  else if (ctrl && key === "k") {
    const { from, to } = state.selection.main;
    if (from !== to) replaceSelection(viewInstance, from, to, "");
    else replaceSelection(viewInstance, head, line.to + (line.to < state.doc.length ? 1 : 0), "");
    command = "C-k";
  }
  else if (ctrl && key === "w") { const { from, to } = state.selection.main; if (from !== to) replaceSelection(viewInstance, from, to, ""); command = "C-w"; }
  else if (ctrl && key === "y") {
    const killed = viewInstance.state.field(killRing);
    const { from, to } = state.selection.main;
    replaceSelection(viewInstance, from, to, killed);
    command = "C-y";
  }
  else if (ctrl && (key === "/" || code === "Slash")) { undo(viewInstance); mark = undefined; command = "C-/"; }
  else if (ctrl && code === "Space") { mark = head; viewInstance.dispatch({ selection: { anchor: head } }); command = "C-SPC"; }
  else if (meta && metaCode === "KeyU") { transformWord(viewInstance, (word) => word.toUpperCase()); command = "M-u"; }
  else if (meta && metaCode === "KeyL") { transformWord(viewInstance, (word) => word.toLowerCase()); command = "M-l"; }
  else if (meta && metaCode === "KeyC") { transformWord(viewInstance, (word) => word ? `${word[0]?.toUpperCase() ?? ""}${word.slice(1).toLowerCase()}` : word); command = "M-c"; }
  else if (ctrl && key === "s") { openSearch(viewInstance, 1); command = "C-s"; }
  else if (ctrl && key === "r") { openSearch(viewInstance, -1); command = "C-r"; }
  else return false;

  event.preventDefault();
  if (metaPending) {
    metaPending = false;
    if (metaTimer !== undefined) window.clearTimeout(metaTimer);
  }
  log(command);
  updateFeedback();
  return true;
}

function resetLesson(): void {
  completed.delete(lessonIndex);
  localStorage.setItem(completedKey, JSON.stringify([...completed]));
  render();
}

function buildEditor(lesson: Lesson): void {
  view?.destroy();
  mark = undefined;
  metaPending = false;
  if (metaTimer !== undefined) window.clearTimeout(metaTimer);
  attemptHistory = [];
  hintIndex = 0;
  searchSession = undefined;
  const editor = document.querySelector<HTMLDivElement>("#editor");
  if (!editor) throw new Error("Editor root is missing");
  const state = EditorState.create({
    doc: lesson.buffer,
    selection: { anchor: Math.min(lesson.initialCursor ?? 0, lesson.buffer.length) },
    extensions: [
      basicSetup, history(), commandHistory, killRing,
      keymap.of([...defaultKeymap, ...historyKeymap]),
      Prec.highest(EditorView.domEventHandlers({
        keydown: (event, viewInstance) => handleCommand(viewInstance, event),
        blur: () => { metaPending = false; }
      })),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && searchSession === undefined) mark = undefined;
      }),
      EditorView.theme({
        "&": { backgroundColor: "#101419", color: "#e7ece8", height: "100%" },
        ".cm-content": { caretColor: "#86d39b", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "1rem", padding: "24px 26px", minHeight: "170px" },
        ".cm-cursor, .cm-dropCursor": { borderLeftColor: "#86d39b" },
        ".cm-selectionBackground, ::selection": { backgroundColor: "#315b4a !important" },
        ".cm-activeLine": { backgroundColor: "transparent" },
        ".cm-gutters": { display: "none" },
        ".cm-scroller": { overflow: "auto" }
      })
    ]
  });
  view = new EditorView({ state, parent: editor });
  requestAnimationFrame(() => view?.focus());
}

function checkContext(): ValidationContext | undefined {
  if (!view) return undefined;
  const selection = view.state.selection.main;
  return { text: view.state.doc.toString(), history: attemptHistory, selectionFrom: selection.from, selectionTo: selection.to };
}

function updateFeedback(): void {
  const context = checkContext();
  if (!context) return;
  const feedback = document.querySelector<HTMLDivElement>("#feedback");
  if (completed.has(lessonIndex)) return;
  if (lessons[lessonIndex].validate(context)) {
    completed.add(lessonIndex);
    localStorage.setItem(completedKey, JSON.stringify([...completed]));
    if (feedback) { feedback.className = "feedback success"; feedback.textContent = lessons[lessonIndex].success; }
    renderPrimaryButton();
  }
}

function renderPrimaryButton(): void {
  const button = document.querySelector<HTMLButtonElement>("#primary");
  const hint = document.querySelector<HTMLSpanElement>("#shortcut-action");
  if (!button) return;
  if (lessonIndex === lessons.length - 1) {
    button.textContent = "Finish practice";
    button.disabled = true;
  } else {
    button.innerHTML = "Next lesson <span>→</span>";
  }
  if (hint) hint.textContent = lessonIndex === lessons.length - 1 ? "complete" : "for next lesson";
}

function primaryAction(): void {
  if (completed.has(lessonIndex)) {
    if (lessonIndex < lessons.length - 1) navigate(lessonIndex + 1);
    else {
      const feedback = document.querySelector<HTMLDivElement>("#feedback");
      if (feedback) feedback.textContent = "Practice complete.";
      requestAnimationFrame(() => view?.focus());
    }
  } else {
    const context = checkContext();
    const feedback = document.querySelector<HTMLDivElement>("#feedback");
    if (context && lessons[lessonIndex].validate(context)) updateFeedback();
    else if (feedback) {
      feedback.className = "feedback nudge";
      feedback.textContent = "The current state is not complete yet. Follow the lesson hint and try again.";
      requestAnimationFrame(() => view?.focus());
    }
  }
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

function render(): void {
  const lesson = lessons[lessonIndex];
  appRoot.innerHTML = `
    <header class="topbar">
      <div class="brand"><span class="brand-mark">⌘</span><span>Emacs Dojo</span></div>
      <div class="header-tools"><button class="button secondary" id="lessons-toggle" aria-expanded="false">Lessons</button><div class="progress-wrap"><span>Lesson ${lessonIndex + 1} / ${lessons.length}</span><div class="progress-track"><div class="progress-value" style="width:${((lessonIndex + 1) / lessons.length) * 100}%"></div></div></div></div>
      <div class="lesson-picker" id="lesson-picker" hidden>${lessons.map((item, index) => `<button class="lesson-item ${index === lessonIndex ? "current" : ""}" data-lesson="${index}"><span>${String(index + 1).padStart(2, "0")}</span>${item.title}<b>${completed.has(index) ? "✓" : ""}</b></button>`).join("")}</div>
    </header>
    <main class="lesson-shell">
      <section class="lesson-copy"><p class="eyebrow">Practice ${String(lessonIndex + 1).padStart(2, "0")}</p><h1>${lesson.title}</h1><p class="explanation">${lesson.explanation}</p><div class="task"><span class="task-label">Your task</span><strong>${lesson.task}</strong></div></section>
      <section class="editor-card" aria-label="Emacs practice editor"><div class="editor-bar"><span class="dot"></span><span>scratch-buffer</span></div><div id="editor"></div></section>
      <div class="hints"><button class="hint-button" id="hint">Show hint</button><span id="hint-text"></span></div>
      <div class="feedback" id="feedback" aria-live="polite"></div>
      <div class="actions"><span class="left-actions"><button class="button secondary" id="reset">Reset</button><button class="button secondary" id="previous" ${lessonIndex === 0 ? "disabled" : ""}>← Previous lesson</button></span><span class="action-center"><span class="primary-hint">⌘↵ / Ctrl↵ <span id="shortcut-action">${completed.has(lessonIndex) ? "for next lesson" : "to check"}</span></span><button class="button primary" id="primary">${completed.has(lessonIndex) ? (lessonIndex === lessons.length - 1 ? "Finish practice" : "Next lesson") : "Check answer"} <span>→</span></button></span></div>
    </main>
  `;
  buildEditor(lesson);
  document.querySelector("#reset")?.addEventListener("click", resetLesson);
  document.querySelector("#previous")?.addEventListener("click", () => navigate(lessonIndex - 1));
  document.querySelector("#primary")?.addEventListener("click", primaryAction);
  document.querySelector("#lessons-toggle")?.addEventListener("click", togglePicker);
  document.querySelector("#hint")?.addEventListener("click", () => {
    hintIndex++;
    const hint = document.querySelector<HTMLSpanElement>("#hint-text");
    if (hint) hint.textContent = lesson.hints[Math.min(hintIndex - 1, lesson.hints.length - 1)] ?? "Try the command you are practicing.";
    const button = document.querySelector<HTMLButtonElement>("#hint");
    if (button) button.textContent = hintIndex >= lesson.hints.length ? "Hint shown" : "Show next hint";
  });
  document.querySelectorAll<HTMLButtonElement>("[data-lesson]").forEach((item) => item.addEventListener("click", () => navigate(Number(item.dataset.lesson))));
  document.removeEventListener("keydown", globalKeydown);
  document.addEventListener("keydown", globalKeydown);
}

function globalKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    const picker = document.querySelector<HTMLDivElement>("#lesson-picker");
    if (picker && !picker.hidden) {
      event.preventDefault();
      picker.hidden = true;
      document.querySelector("#lessons-toggle")?.setAttribute("aria-expanded", "false");
      requestAnimationFrame(() => view?.focus());
    }
  }
  if ((event.ctrlKey || event.metaKey) && event.code === "Enter" && !(event.target as HTMLElement).closest(".cm-editor")) {
    event.preventDefault();
    primaryAction();
  }
}

render();
