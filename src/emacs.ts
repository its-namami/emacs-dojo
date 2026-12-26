// A small, DOM-free model of Emacs: buffers, windows, files, kill ring, undo,
// search, prompts and keyboard macros. Feed it keys with `press`.

import { BINDINGS, COMMANDS, PREFIXES } from "./commands";

type Change = { at: number; removed: string; inserted: string };
type UndoGroup = { changes: Change[]; before: number; after: number };
type SearchStep = { query: string; from: number; to: number; point: number; failing: boolean; wrapped: boolean };
type Search = { backward: boolean; origin: number; steps: SearchStep[] };

type Buffer = {
  name: string;
  text: string;
  /** What is on disk. null for buffers without a file, such as *Help*. */
  savedText: string | null;
  mark: number | null;
  markActive: boolean;
  undoGroups: UndoGroup[];
  undoNext: number;
  /** Where the cursor was when the buffer was last shown. */
  point: number;
};

/** Two windows can show the same buffer, each with its own point. */
export type Window = { buffer: Buffer; point: number; /** First visible line. */ top: number };

type Prompt = { label: string; input: string; note: string; choices: string[]; accept: (input: string) => void };
type Replacing = { from: string; to: string; at: number; count: number };

export type EmacsOptions = {
  text: string;
  name?: string;
  /** Files on the pretend disk, by name. */
  files?: Record<string, string>;
  /** Names of files that are already open in the background. */
  open?: string[];
  point?: number;
  rows?: number;
  killRing?: string[];
  /** Extra bindings owned by the app, for example "C-c n". */
  bindings?: Record<string, () => void>;
};

/** A command that cannot run. Shown in the echo area, like in Emacs. */
class Signal extends Error {}

const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);
const newBuffer = (name: string, text: string, savedText: string | null, point = 0): Buffer => ({
  name, text, savedText, point, mark: null, markActive: false, undoGroups: [], undoNext: 0,
});

/** Like Emacs: "Red" becomes "Blue" when "red" is replaced with "blue". */
function matchCase(replacement: string, replaced: string): string {
  if (replaced.length > 1 && replaced === replaced.toUpperCase() && replaced !== replaced.toLowerCase()) return replacement.toUpperCase();
  if (replaced[0] !== replaced[0].toLowerCase()) return replacement[0].toUpperCase() + replacement.slice(1);
  return replacement;
}

export class Emacs {
  /** Most recently used first. */
  buffers: Buffer[];
  /** One or two. */
  windows: Window[];
  window: Window;
  split: "below" | "right" = "below";
  readonly files: Record<string, string>;
  killRing: string[];
  echo = "";
  search: Search | null = null;
  prompt: Prompt | null = null;
  replacing: Replacing | null = null;
  /** The key last looked up with `C-h k`. */
  describedKey = "";
  /** Name of the command run by the last key, or "" if there was none. */
  lastCommand = "";

  private prefix = "";
  private command = "";
  private goalColumn = 0;
  private yankIndex = 0;
  private changes: Change[] = [];
  private lastQuery = "";
  private recording: string[] | null = null;
  private macro: string[] = [];
  private replaying = false;
  private failed = false;
  private describing = false;
  private readonly frameRows: number;
  private readonly appBindings: Record<string, () => void>;

  constructor(options: EmacsOptions) {
    const { text, name = "practice", files = {}, open = [] } = options;
    this.files = { ...files, [name]: text };
    this.buffers = [name, ...open].map((file) => newBuffer(file, this.files[file], this.files[file]));
    this.window = { buffer: this.buffers[0], point: options.point ?? 0, top: 0 };
    this.windows = [this.window];
    this.frameRows = options.rows ?? 10;
    this.killRing = [...(options.killRing ?? [])];
    this.appBindings = options.bindings ?? {};
    this.keepPointVisible();
  }

  // The buffer and window that have the cursor.
  get buffer(): Buffer { return this.window.buffer; }
  get text(): string { return this.buffer.text; }
  set text(text: string) { this.buffer.text = text; }
  get savedText(): string | null { return this.buffer.savedText; }
  get mark(): number | null { return this.buffer.mark; }
  set mark(mark: number | null) { this.buffer.mark = mark; }
  get markActive(): boolean { return this.buffer.markActive; }
  set markActive(active: boolean) { this.buffer.markActive = active; }
  get point(): number { return this.window.point; }
  set point(point: number) { this.window.point = point; }
  get top(): number { return this.window.top; }
  set top(top: number) { this.window.top = top; }

  /** Lines that fit in each window. A second mode line takes up space as well. */
  get rows(): number {
    return this.windows.length === 2 && this.split === "below" ? Math.floor(this.frameRows / 2) - 1 : this.frameRows;
  }

  /** Something is half finished: a search, a question, a recording. */
  get isBusy(): boolean {
    return Boolean(this.search || this.prompt || this.replacing || this.recording || this.describing);
  }

  get region(): { from: number; to: number } | null {
    if (!this.markActive || this.mark === null) return null;
    return { from: Math.min(this.mark, this.point), to: Math.max(this.mark, this.point) };
  }

  get match(): { from: number; to: number } | null {
    if (this.replacing) return { from: this.replacing.at, to: this.replacing.at + this.replacing.from.length };
    const step = this.search?.steps.at(-1);
    return step?.query && !step.failing ? step : null;
  }

  get searchQuery(): string {
    return this.replacing?.from ?? this.search?.steps.at(-1)?.query ?? "";
  }

  get isRecording(): boolean {
    return this.recording !== null;
  }

  get lines(): string[] {
    return this.text.split("\n");
  }

  lineAt(position: number): number {
    return this.text.slice(0, position).split("\n").length - 1;
  }

  /** Runs one key. Returns the command name, or null while a sequence is incomplete. */
  press(key: string): string | null {
    this.recording?.push(key);
    this.failed = false;
    this.echo = "";
    // Keys that start with C-c belong to the dojo, even in the middle of a question.
    const forDojo = key === "C-c" || this.prefix === "C-c";
    if (!forDojo && this.modeKey(key)) {
      this.keepPointVisible();
      return this.lastCommand;
    }

    const sequence = this.resolve(key);
    if (sequence === null) return null;

    const name = BINDINGS[sequence];
    if (this.describing) {
      this.describing = false;
      this.run("describe-key", () => this.showKeyHelp(sequence));
    } else if (this.appBindings[sequence]) {
      this.appBindings[sequence]();
      this.showPrompt();
    } else if (name) {
      this.run(name, COMMANDS[name].run);
    } else if (sequence === "q" && this.buffer.name === "*Help*") {
      this.run("quit-window", () => this.quitWindow());
    } else if (sequence === "SPC" || [...sequence].length === 1) {
      this.run("self-insert-command", (emacs) => emacs.insert(sequence === "SPC" ? " " : sequence));
    } else {
      this.fail(`${sequence} is undefined`);
      this.lastCommand = "";
    }
    this.keepPointVisible();
    return this.lastCommand;
  }

  // --- Reading keys -------------------------------------------------------

  /** Handles keys that mean something else for the moment. Returns false for normal keys. */
  private modeKey(key: string): boolean {
    if (this.prompt) return this.promptKey(key);
    if (this.replacing) return this.replaceKey(key);
    return this.search !== null && this.searchKey(key);
  }

  /** Combines prefixes with `key`. Returns null while a sequence is incomplete. */
  private resolve(key: string): string | null {
    const prefix = this.prefix;
    this.prefix = "";
    if (key === "C-g" && !this.describing) return "C-g";

    let sequence = prefix ? `${prefix} ${key}` : key;
    if (prefix.endsWith("ESC")) {
      if (key === "ESC") {
        if (prefix.endsWith("ESC ESC")) return "C-g";
      } else {
        // ESC x is the same key as M-x.
        sequence = prefix.replace(/ ?(ESC ?)+$/, "");
        sequence = `${sequence ? `${sequence} ` : ""}M-${key.length === 1 ? key.toLowerCase() : key}`;
      }
    }
    if (PREFIXES.includes(sequence) || sequence.endsWith("ESC")) {
      this.prefix = sequence;
      this.echo = `${sequence}-`;
      return null;
    }
    return sequence;
  }

  private run(name: string, action: (emacs: Emacs) => void): void {
    this.command = name;
    const before = this.point;
    try {
      action(this);
    } catch (error) {
      if (!(error instanceof Signal)) throw error;
      this.fail(error.message);
    }
    if (this.changes.length > 0) this.commitChanges(before);
    // Not always `name`: M-x runs another command inside this one.
    this.lastCommand = this.command;
  }

  private fail(message: string): void {
    this.failed = true;
    this.echo = message;
  }

  private previousWas(...names: string[]): boolean {
    return names.includes(this.lastCommand);
  }

  // --- Moving -------------------------------------------------------------

  private lineStart(position = this.point): number {
    return this.text.lastIndexOf("\n", position - 1) + 1;
  }

  private lineEnd(position = this.point): number {
    const end = this.text.indexOf("\n", position);
    return end < 0 ? this.text.length : end;
  }

  private startOfLineNumber(line: number): number {
    return this.lines.slice(0, line).reduce((sum, text) => sum + text.length + 1, 0);
  }

  private wordEnd(position = this.point): number {
    while (position < this.text.length && !isWord(this.text[position])) position++;
    while (position < this.text.length && isWord(this.text[position])) position++;
    return position;
  }

  private wordStart(position = this.point): number {
    while (position > 0 && !isWord(this.text[position - 1])) position--;
    while (position > 0 && isWord(this.text[position - 1])) position--;
    return position;
  }

  moveChar(step: 1 | -1): void {
    const target = this.point + step;
    if (target < 0) throw new Signal("Beginning of buffer");
    if (target > this.text.length) throw new Signal("End of buffer");
    this.point = target;
  }

  moveLine(step: 1 | -1): void {
    if (!this.previousWas("next-line", "previous-line")) this.goalColumn = this.point - this.lineStart();
    const target = this.lineAt(this.point) + step;
    if (target < 0) {
      this.point = 0;
      throw new Signal("Beginning of buffer");
    }
    if (target >= this.lines.length) {
      this.point = this.text.length;
      throw new Signal("End of buffer");
    }
    const start = this.startOfLineNumber(target);
    this.point = Math.min(start + this.goalColumn, this.lineEnd(start));
  }

  moveToLineStart(): void {
    this.point = this.lineStart();
  }

  moveToLineEnd(): void {
    this.point = this.lineEnd();
  }

  moveWord(step: 1 | -1): void {
    this.point = step > 0 ? this.wordEnd() : this.wordStart();
  }

  moveToBufferEdge(edge: "start" | "end"): void {
    if (!this.markActive) this.mark = this.point;
    this.point = edge === "start" ? 0 : this.text.length;
  }

  scroll(direction: 1 | -1): void {
    const page = this.rows - 2;
    if (direction > 0) {
      if (this.top + this.rows >= this.lines.length) throw new Signal("End of buffer");
      this.top += page;
      if (this.lineAt(this.point) < this.top) this.point = this.startOfLineNumber(this.top);
    } else {
      if (this.top === 0) throw new Signal("Beginning of buffer");
      this.top = Math.max(0, this.top - page);
      const last = this.top + this.rows - 1;
      if (this.lineAt(this.point) > last) this.point = this.startOfLineNumber(last);
    }
  }

  recenter(): void {
    this.top = Math.max(0, this.lineAt(this.point) - Math.floor(this.rows / 2));
  }

  gotoLine(): void {
    this.ask("Goto line: ", (input) => {
      const line = Number.parseInt(input, 10);
      if (!(line > 0)) throw new Signal("Please enter a number");
      if (!this.markActive) this.mark = this.point;
      this.point = this.startOfLineNumber(Math.min(line, this.lines.length) - 1);
    });
  }

  private keepPointVisible(): void {
    for (const window of this.windows) {
      const lines = window.buffer.text.slice(0, window.point).split("\n").length - 1;
      if (lines < window.top || lines >= window.top + this.rows) window.top = Math.max(0, lines - Math.floor(this.rows / 2));
    }
  }

  // --- Changing text ------------------------------------------------------

  private replace(from: number, to: number, inserted: string): void {
    const removed = this.text.slice(from, to);
    if (this.buffer.name === "*Help*") throw new Signal("Buffer is read-only: *Help*");
    if (removed === inserted) return;
    this.text = this.text.slice(0, from) + inserted + this.text.slice(to);
    this.changes.push({ at: from, removed, inserted });
    const shift = (position: number) =>
      position <= from ? position : position >= to ? position + inserted.length - removed.length : from;
    if (this.mark !== null) this.mark = shift(this.mark);
    for (const window of this.windows) {
      if (window !== this.window && window.buffer === this.buffer) window.point = shift(window.point);
    }
    this.markActive = false;
  }

  /** Stores the changes of one command as one undo step. Typing is grouped. */
  private commitChanges(before: number): void {
    const last = this.buffer.undoGroups.at(-1);
    const typing = this.command === "self-insert-command";
    if (typing && last && this.lastCommand === this.command && last.changes.length < 20) {
      last.changes.push(...this.changes);
      last.after = this.point;
    } else {
      this.buffer.undoGroups.push({ changes: this.changes, before, after: this.point });
    }
    this.changes = [];
  }

  insert(text: string): void {
    const at = this.point;
    this.replace(at, at, text);
    this.point = at + text.length;
  }

  openLine(): void {
    this.replace(this.point, this.point, "\n");
  }

  sortLines(): void {
    const { from, to } = this.markedText();
    const start = this.lineStart(from);
    // A region that ends at the start of a line does not include that line.
    const end = to > start && this.text[to - 1] === "\n" ? to - 1 : this.lineEnd(to);
    const lines = this.text.slice(start, end).split("\n");
    this.replace(start, end, lines.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).join("\n"));
  }

  deleteChar(): void {
    if (this.point === this.text.length) throw new Signal("End of buffer");
    this.replace(this.point, this.point + 1, "");
  }

  deleteBackward(): void {
    const { from, to } = this.region ?? { from: this.point - 1, to: this.point };
    if (from < 0) throw new Signal("Beginning of buffer");
    this.replace(from, to, "");
    this.point = from;
  }

  transposeChars(): void {
    const atLineEnd = this.point === this.lineEnd() && this.point - this.lineStart() >= 2;
    const middle = atLineEnd ? this.point - 1 : this.point;
    if (middle === 0) throw new Signal("Beginning of buffer");
    if (middle === this.text.length) throw new Signal("End of buffer");
    this.replace(middle - 1, middle + 1, this.text[middle] + this.text[middle - 1]);
    this.point = middle + 1;
  }

  changeWord(change: (word: string) => string): void {
    const end = this.wordEnd();
    this.replace(this.point, end, change(this.text.slice(this.point, end)));
    this.point = end;
  }

  /**
   * Walks back through history. Undoing is itself recorded, so once any other
   * command breaks the chain, undo starts undoing the undos.
   */
  undo(): void {
    if (!this.previousWas("undo")) this.buffer.undoNext = this.buffer.undoGroups.length;
    const group = this.buffer.undoGroups[this.buffer.undoNext - 1];
    if (!group) throw new Signal("No further undo information");
    this.buffer.undoNext--;
    const inverse = [...group.changes]
      .reverse()
      .map(({ at, removed, inserted }) => ({ at, removed: inserted, inserted: removed }));
    for (const { at, removed, inserted } of inverse) {
      this.text = this.text.slice(0, at) + inserted + this.text.slice(at + removed.length);
    }
    this.buffer.undoGroups.push({ changes: inverse, before: group.after, after: group.before });
    this.point = group.before;
    if (this.mark !== null) this.mark = Math.min(this.mark, this.text.length);
    for (const window of this.windows) window.point = Math.min(window.point, window.buffer.text.length);
    this.markActive = false;
    this.echo = "Undo";
  }

  // --- Killing and yanking ------------------------------------------------

  private kill(from: number, to: number, side: "after" | "before" = "after"): void {
    const text = this.text.slice(from, to);
    if (this.previousWas("kill-line", "kill-word", "backward-kill-word", "kill-region") && this.killRing.length > 0) {
      this.killRing[0] = side === "after" ? this.killRing[0] + text : text + this.killRing[0];
    } else {
      this.killRing.unshift(text);
    }
    this.replace(from, to, "");
    this.point = from;
  }

  killLine(): void {
    if (this.point === this.text.length) throw new Signal("End of buffer");
    const end = this.lineEnd();
    this.kill(this.point, end === this.point ? end + 1 : end);
  }

  killWord(step: 1 | -1): void {
    const end = step > 0 ? this.wordEnd() : this.wordStart();
    if (end === this.point) throw new Signal(step > 0 ? "End of buffer" : "Beginning of buffer");
    if (step > 0) this.kill(this.point, end);
    else this.kill(end, this.point, "before");
  }

  private markedText(): { from: number; to: number } {
    if (this.mark === null) throw new Signal("The mark is not set now, so there is no region");
    return { from: Math.min(this.mark, this.point), to: Math.max(this.mark, this.point) };
  }

  killRegion(): void {
    const { from, to } = this.markedText();
    this.kill(from, to);
    this.markActive = false;
  }

  copyRegion(): void {
    const { from, to } = this.markedText();
    this.killRing.unshift(this.text.slice(from, to));
    this.markActive = false;
    this.echo = "Copied";
  }

  yank(): void {
    if (this.killRing.length === 0) throw new Signal("Kill ring is empty");
    this.yankIndex = 0;
    this.mark = this.point;
    this.markActive = false;
    this.insert(this.killRing[0]);
  }

  yankPop(): void {
    if (!this.previousWas("yank", "yank-pop") || this.mark === null) {
      throw new Signal("M-y only works right after C-y");
    }
    this.yankIndex = (this.yankIndex + 1) % this.killRing.length;
    const start = this.mark;
    const text = this.killRing[this.yankIndex];
    this.replace(start, this.point, text);
    this.mark = start;
    this.point = start + text.length;
  }

  // --- Mark ---------------------------------------------------------------

  toggleMark(): void {
    if (this.previousWas("set-mark-command") && this.markActive) {
      this.markActive = false;
      this.echo = "Mark deactivated";
      return;
    }
    this.mark = this.point;
    this.markActive = true;
    this.echo = "Mark set";
  }

  exchangePointAndMark(): void {
    if (this.mark === null) throw new Signal("No mark set in this buffer");
    [this.point, this.mark] = [this.mark, this.point];
    this.markActive = true;
  }

  markWholeBuffer(): void {
    this.mark = this.text.length;
    this.point = 0;
    this.markActive = true;
  }

  quit(): void {
    this.markActive = false;
    this.recording = null;
    throw new Signal("Quit");
  }

  // --- Questions in the echo area ------------------------------------------

  private ask(label: string, accept: (input: string) => void, choices: string[] = []): void {
    this.prompt = { label, accept, choices, input: "", note: "" };
    this.showPrompt();
  }

  private showPrompt(): void {
    if (this.prompt) this.echo = this.prompt.label + this.prompt.input;
  }

  private promptKey(key: string): boolean {
    const prompt = this.prompt!;
    prompt.note = "";
    if (key === "RET") {
      this.prompt = null;
      this.run("exit-minibuffer", () => prompt.accept(prompt.input));
      return true;
    }
    if (key === "C-g") {
      this.prompt = null;
      this.fail("Quit");
      this.lastCommand = "abort-minibuffers";
      return true;
    }
    this.lastCommand = "";
    if (key === "TAB") {
      this.complete(prompt);
      this.lastCommand = "minibuffer-complete";
    } else if (key === "DEL") {
      prompt.input = prompt.input.slice(0, -1);
    } else if (key === "SPC" || [...key].length === 1) {
      prompt.input += key === "SPC" ? " " : key;
    }
    this.showPrompt();
    return true;
  }

  /** Extends the input as far as all choices agree. */
  private complete(prompt: Prompt): void {
    const found = prompt.choices.filter((choice) => choice.startsWith(prompt.input));
    if (found.length === 0) {
      prompt.note = "[No match]";
      return;
    }
    let common = found[0];
    while (!found.every((choice) => choice.startsWith(common))) common = common.slice(0, -1);
    if (common === prompt.input) prompt.note = found.length === 1 ? "[Sole completion]" : `{${found.slice(0, 4).join(", ")}${found.length > 4 ? ", ..." : ""}}`;
    prompt.input = common;
  }

  /** The choice that is meant, also if it was not typed to the end. */
  private pick(input: string, choices: string[]): string {
    const found = choices.filter((choice) => choice.startsWith(input));
    if (choices.includes(input)) return input;
    if (found.length !== 1) throw new Signal(`${input} [No match]`);
    return found[0];
  }

  runByName(): void {
    const names = Object.keys(COMMANDS).sort();
    this.ask("M-x ", (input) => {
      const name = this.pick(input, names);
      this.run(name, COMMANDS[name].run);
    }, names);
  }

  // --- Help ---------------------------------------------------------------

  describeKey(): void {
    this.describing = true;
    this.echo = "Describe key: ";
  }

  private showKeyHelp(key: string): void {
    const name = BINDINGS[key] ?? (key === "SPC" || [...key].length === 1 ? "self-insert-command" : "");
    this.describedKey = key;
    if (this.appBindings[key]) throw new Signal(`${key} belongs to the dojo, not to Emacs`);
    if (!name) throw new Signal(`${key} is undefined`);
    const does = COMMANDS[name]?.does ?? "Types the character.";
    this.buffers = this.buffers.filter((buffer) => buffer.name !== "*Help*");
    const help = newBuffer("*Help*", `${key} runs the command ${name}.\n\n${does}`, null);
    this.buffers.push(help);
    if (this.windows.length === 1) this.splitWindow("below");
    const other = this.windows.find((window) => window !== this.window)!;
    Object.assign(other, { buffer: help, point: 0, top: 0 });
    this.echo = "Type C-x 1 to close the help window";
  }

  private quitWindow(): void {
    if (this.windows.length > 1) this.deleteWindow();
    else this.show(this.otherBuffer());
  }

  // --- Files and buffers --------------------------------------------------

  findFile(): void {
    this.ask("Find file: ~/dojo/", (name) => {
      if (!name) throw new Signal("Type the name of a file");
      let buffer = this.buffers.find((candidate) => candidate.name === name);
      if (!buffer) {
        const isNew = this.files[name] === undefined;
        buffer = newBuffer(name, this.files[name] ?? "", this.files[name] ?? "");
        if (isNew) this.echo = "(New file)";
      }
      this.show(buffer);
    }, Object.keys(this.files));
  }

  save(): void {
    const { name, text, savedText } = this.buffer;
    if (savedText === null) throw new Signal(`${name} has no file`);
    this.echo = text === savedText ? "(No changes need to be saved)" : `Wrote ~/dojo/${name}`;
    this.buffer.savedText = this.files[name] = text;
  }

  /** The buffer used last, preferably one that is not visible already. */
  private otherBuffer(): Buffer {
    const others = this.buffers.filter((buffer) => buffer !== this.buffer);
    const hidden = others.find((buffer) => !this.windows.some((window) => window.buffer === buffer));
    return hidden ?? others[0] ?? newBuffer("*scratch*", "", null);
  }

  private show(buffer: Buffer, window = this.window): void {
    window.buffer.point = window.point;
    Object.assign(window, { buffer, point: Math.min(buffer.point, buffer.text.length), top: 0 });
    this.buffers = [buffer, ...this.buffers.filter((other) => other !== buffer)];
  }

  switchBuffer(): void {
    const other = this.otherBuffer();
    this.ask(`Switch to buffer (default ${other.name}): `, (name) => {
      this.show(name ? this.buffers.find((buffer) => buffer.name === name) ?? newBuffer(name, "", null) : other);
    }, this.buffers.map((buffer) => buffer.name));
  }

  killBuffer(): void {
    const names = this.buffers.map((buffer) => buffer.name);
    this.ask(`Kill buffer (default ${this.buffer.name}): `, (input) => {
      const name = input ? this.pick(input, names) : this.buffer.name;
      const buffer = this.buffers.find((candidate) => candidate.name === name)!;
      if (buffer.savedText === null || buffer.text === buffer.savedText) return this.close(buffer);
      this.ask(`Buffer ${name} modified; kill anyway? (yes or no) `, (answer) => {
        if (answer === "yes") this.close(buffer);
      }, ["yes", "no"]);
    }, names);
  }

  private close(buffer: Buffer): void {
    this.buffers = this.buffers.filter((other) => other !== buffer);
    const next = this.otherBuffer();
    for (const window of this.windows) if (window.buffer === buffer) this.show(next, window);
  }

  // --- Windows ------------------------------------------------------------

  splitWindow(direction: "below" | "right"): void {
    if (this.windows.length > 1) throw new Signal("Window too small for splitting");
    this.split = direction;
    this.windows.push({ ...this.window });
  }

  otherWindow(): void {
    if (this.windows.length === 1) throw new Signal("No other window to select");
    this.window = this.windows.find((window) => window !== this.window)!;
  }

  deleteWindow(): void {
    if (this.windows.length === 1) throw new Signal("Attempt to delete sole ordinary window");
    this.otherWindow();
    this.deleteOtherWindows();
  }

  deleteOtherWindows(): void {
    this.windows = [this.window];
  }

  // --- Query replace ------------------------------------------------------

  queryReplace(): void {
    this.ask("Query replace: ", (from) => {
      if (!from) throw new Signal("Type the text to replace");
      this.ask(`Query replace ${from} with: `, (to) => {
        this.replacing = { from, to, at: this.point, count: 0 };
        this.nextReplacement(this.point);
      });
    });
  }

  /** Returns false if the key ends the replacing and still has to run. */
  private replaceKey(key: string): boolean {
    const { at, from } = this.replacing!;
    if (key === "C-g") {
      this.replacing = null;
      this.fail("Quit");
      this.lastCommand = "keyboard-quit";
      return true;
    }
    const actions: Record<string, () => void> = {
      y: () => this.nextReplacement(this.replaceMatch()),
      n: () => this.nextReplacement(at + from.length),
      "!": () => {
        while (this.replacing) this.nextReplacement(this.replaceMatch());
      },
      ".": () => {
        this.replaceMatch();
        this.endReplacing();
      },
      q: () => this.endReplacing(),
    };
    const action = actions[{ SPC: "y", DEL: "n", RET: "q" }[key] ?? key];
    this.run("query-replace", action ?? actions.q);
    return action !== undefined;
  }

  /** Returns where the search goes on. */
  private replaceMatch(): number {
    const replacing = this.replacing!;
    const { at, from, to } = replacing;
    const keepCase = to && from + to === (from + to).toLowerCase();
    const inserted = keepCase ? matchCase(to, this.text.slice(at, at + from.length)) : to;
    this.replace(at, at + from.length, inserted);
    this.point = at + inserted.length;
    replacing.count++;
    return this.point;
  }

  private nextReplacement(start: number): void {
    const { from, to } = this.replacing!;
    const text = from === from.toLowerCase() ? this.text.toLowerCase() : this.text;
    const at = text.indexOf(from, start);
    if (at < 0) return this.endReplacing();
    this.replacing!.at = at;
    this.point = at + from.length;
    this.echo = `Replace ${from} with ${to}? (y, n, !, q)`;
  }

  private endReplacing(): void {
    const { count } = this.replacing!;
    this.replacing = null;
    this.echo = `Replaced ${count} occurrence${count === 1 ? "" : "s"}`;
  }

  // --- Incremental search -------------------------------------------------

  startSearch(backward: boolean): void {
    const start = { query: "", from: this.point, to: this.point, point: this.point, failing: false, wrapped: false };
    this.search = { backward, origin: this.point, steps: [start] };
    this.showSearch();
  }

  /** Handles a key during a search. Returns false if the key ends it and still has to run. */
  private searchKey(key: string): boolean {
    const search = this.search!;
    const step = search.steps.at(-1)!;

    if (key === "C-s" || key === "C-r") {
      const backward = key === "C-r";
      const wrap = step.failing && backward === search.backward;
      search.backward = backward;
      this.lastCommand = backward ? "isearch-repeat-backward" : "isearch-repeat-forward";
      const start = wrap ? (backward ? this.text.length : 0) : this.point;
      const query = step.query || this.lastQuery;
      if (query) this.find(query, backward ? start - query.length : start, wrap || step.wrapped);
    } else if (key === "DEL") {
      if (search.steps.length > 1) search.steps.pop();
      this.point = search.steps.at(-1)!.point;
      this.lastCommand = "isearch-delete-char";
    } else if (key === "C-g") {
      if (step.failing) {
        while (search.steps.at(-1)!.failing) search.steps.pop();
        this.point = search.steps.at(-1)!.point;
      } else {
        this.point = search.origin;
        this.search = null;
        this.fail("Quit");
      }
      this.lastCommand = "isearch-abort";
    } else if (key === "RET") {
      this.endSearch();
      this.lastCommand = "isearch-exit";
      return true;
    } else if (key === "SPC" || [...key].length === 1 || key === "C-w") {
      let added = key === "SPC" ? " " : key;
      if (key === "C-w") added = this.text.slice(step.to, this.wordEnd(step.to));
      const query = step.query + added;
      // A longer query may still match at the place the shorter one was found.
      const start = search.backward && !step.query ? step.from - added.length : step.from;
      if (step.failing) search.steps.push({ ...step, query });
      else this.find(query, start, step.wrapped);
      this.lastCommand = "isearch-printing-char";
    } else {
      this.endSearch();
      return false;
    }
    this.showSearch();
    return true;
  }

  private find(query: string, start: number, wrapped: boolean): void {
    const search = this.search!;
    // Like Emacs, ignore case unless the query contains a capital letter.
    const fold = query === query.toLowerCase();
    const text = fold ? this.text.toLowerCase() : this.text;
    let from = -1;
    if (!search.backward) from = text.indexOf(query, start);
    else if (start >= 0) from = text.lastIndexOf(query, start);

    if (from < 0) {
      const last = search.steps.at(-1)!;
      search.steps.push({ ...last, query, failing: true, wrapped });
      this.failed = true;
      return;
    }
    const to = from + query.length;
    this.point = search.backward ? from : to;
    search.steps.push({ query, from, to, point: this.point, failing: false, wrapped });
  }

  private endSearch(): void {
    const { origin, steps } = this.search!;
    this.lastQuery = steps.at(-1)!.query || this.lastQuery;
    this.search = null;
    if (this.point !== origin && !this.markActive) {
      this.mark = origin;
      this.echo = "Mark saved where search started";
    }
  }

  private showSearch(): void {
    if (!this.search) return;
    const { query, failing, wrapped } = this.search.steps.at(-1)!;
    const label = `${failing ? "failing " : ""}${wrapped ? "wrapped " : ""}I-search${this.search.backward ? " backward" : ""}: `;
    this.echo = label[0].toUpperCase() + label.slice(1) + query;
  }

  // --- Keyboard macros ----------------------------------------------------

  startMacro(): void {
    if (this.replaying) return;
    if (this.recording) throw new Signal("Already defining kbd macro");
    this.recording = [];
    this.echo = "Defining kbd macro...";
  }

  endMacro(keysInCommand: number): void {
    if (!this.recording) throw new Signal("Not defining kbd macro");
    this.macro = this.recording.slice(0, -keysInCommand);
    this.recording = null;
    this.echo = "Keyboard macro defined";
  }

  endOrCallMacro(): void {
    if (this.recording) this.endMacro(1);
    else this.callMacro();
  }

  callMacro(): void {
    if (this.recording) throw new Signal("Can't execute a macro while defining it");
    if (this.replaying) return;
    if (this.macro.length === 0) throw new Signal("No kbd macro has been defined");
    this.replaying = true;
    this.lastCommand = "";
    for (const key of this.macro) {
      this.press(key);
      if (this.failed) break;
    }
    this.replaying = false;
  }
}
