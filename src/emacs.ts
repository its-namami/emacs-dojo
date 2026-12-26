// A small, DOM-free model of one Emacs window: buffer, point, mark, kill ring,
// undo, incremental search and keyboard macros. Feed it keys with `press`.

type Change = { at: number; removed: string; inserted: string };
type UndoGroup = { changes: Change[]; before: number; after: number };
type SearchStep = { query: string; from: number; to: number; point: number; failing: boolean; wrapped: boolean };
type Search = { backward: boolean; origin: number; steps: SearchStep[] };

export type EmacsOptions = {
  text: string;
  point?: number;
  rows?: number;
  killRing?: string[];
  /** Extra bindings owned by the app, for example "C-c n". */
  bindings?: Record<string, () => void>;
};

/** A command that cannot run. Shown in the echo area, like in Emacs. */
class Signal extends Error {}

const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);
const capitalize = (text: string) => {
  const first = text.search(/[\p{L}\p{N}]/u);
  return first < 0 ? text : text.slice(0, first) + text[first].toUpperCase() + text.slice(first + 1).toLowerCase();
};

export class Emacs {
  text: string;
  point: number;
  mark: number | null = null;
  markActive = false;
  killRing: string[];
  echo = "";
  /** First visible line. */
  top = 0;
  readonly rows: number;
  search: Search | null = null;
  savedText: string;
  /** Name of the command run by the last key, or "" if there was none. */
  lastCommand = "";

  private prefix = "";
  private command = "";
  private goalColumn = 0;
  private yankIndex = 0;
  private undoGroups: UndoGroup[] = [];
  private undoNext = 0;
  private changes: Change[] = [];
  private lastQuery = "";
  private recording: string[] | null = null;
  private macro: string[] = [];
  private replaying = false;
  private failed = false;
  private readonly appBindings: Record<string, () => void>;

  constructor(options: EmacsOptions) {
    this.text = options.text;
    this.savedText = options.text;
    this.point = options.point ?? 0;
    this.rows = options.rows ?? 10;
    this.killRing = [...(options.killRing ?? [])];
    this.appBindings = options.bindings ?? {};
    this.keepPointVisible();
  }

  get region(): { from: number; to: number } | null {
    if (!this.markActive || this.mark === null) return null;
    return { from: Math.min(this.mark, this.point), to: Math.max(this.mark, this.point) };
  }

  get match(): SearchStep | null {
    const step = this.search?.steps.at(-1);
    return step?.query && !step.failing ? step : null;
  }

  get searchQuery(): string {
    return this.search?.steps.at(-1)?.query ?? "";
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
    if (this.search && this.searchKey(key)) {
      this.keepPointVisible();
      return this.lastCommand;
    }

    const sequence = this.resolve(key);
    if (sequence === null) return null;

    const name = BINDINGS[sequence];
    if (this.appBindings[sequence]) {
      this.appBindings[sequence]();
    } else if (name) {
      this.run(name, COMMANDS[name]);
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

  /** Combines prefixes with `key`. Returns null while a sequence is incomplete. */
  private resolve(key: string): string | null {
    const prefix = this.prefix;
    this.prefix = "";
    if (key === "C-g") return "C-g";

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
    if (sequence === "C-x" || sequence === "C-c" || sequence.endsWith("ESC")) {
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
    this.lastCommand = name;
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

  private keepPointVisible(): void {
    const line = this.lineAt(this.point);
    if (line < this.top || line >= this.top + this.rows) this.recenter();
    this.top = Math.min(this.top, this.lines.length - 1);
  }

  // --- Changing text ------------------------------------------------------

  private replace(from: number, to: number, inserted: string): void {
    const removed = this.text.slice(from, to);
    if (removed === inserted) return;
    this.text = this.text.slice(0, from) + inserted + this.text.slice(to);
    this.changes.push({ at: from, removed, inserted });
    if (this.mark !== null && this.mark > from) {
      this.mark = this.mark >= to ? this.mark + inserted.length - removed.length : from;
    }
    this.markActive = false;
  }

  /** Stores the changes of one command as one undo step. Typing is grouped. */
  private commitChanges(before: number): void {
    const last = this.undoGroups.at(-1);
    const typing = this.command === "self-insert-command";
    if (typing && last && this.lastCommand === this.command && last.changes.length < 20) {
      last.changes.push(...this.changes);
      last.after = this.point;
    } else {
      this.undoGroups.push({ changes: this.changes, before, after: this.point });
    }
    this.changes = [];
  }

  insert(text: string): void {
    const at = this.point;
    this.replace(at, at, text);
    this.point = at + text.length;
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
    if (!this.previousWas("undo")) this.undoNext = this.undoGroups.length;
    const group = this.undoGroups[this.undoNext - 1];
    if (!group) throw new Signal("No further undo information");
    this.undoNext--;
    const inverse = [...group.changes]
      .reverse()
      .map(({ at, removed, inserted }) => ({ at, removed: inserted, inserted: removed }));
    for (const { at, removed, inserted } of inverse) {
      this.text = this.text.slice(0, at) + inserted + this.text.slice(at + removed.length);
    }
    this.undoGroups.push({ changes: inverse, before: group.after, after: group.before });
    this.point = group.before;
    if (this.mark !== null) this.mark = Math.min(this.mark, this.text.length);
    this.markActive = false;
    this.echo = "Undo";
  }

  save(): void {
    this.echo = this.text === this.savedText ? "(No changes need to be saved)" : "Wrote ~/dojo";
    this.savedText = this.text;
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

const COMMANDS: Record<string, (emacs: Emacs) => void> = {
  "forward-char": (e) => e.moveChar(1),
  "backward-char": (e) => e.moveChar(-1),
  "next-line": (e) => e.moveLine(1),
  "previous-line": (e) => e.moveLine(-1),
  "move-beginning-of-line": (e) => e.moveToLineStart(),
  "move-end-of-line": (e) => e.moveToLineEnd(),
  "forward-word": (e) => e.moveWord(1),
  "backward-word": (e) => e.moveWord(-1),
  "scroll-up-command": (e) => e.scroll(1),
  "scroll-down-command": (e) => e.scroll(-1),
  "beginning-of-buffer": (e) => e.moveToBufferEdge("start"),
  "end-of-buffer": (e) => e.moveToBufferEdge("end"),
  "recenter-top-bottom": (e) => e.recenter(),
  newline: (e) => e.insert("\n"),
  "delete-char": (e) => e.deleteChar(),
  "delete-backward-char": (e) => e.deleteBackward(),
  "transpose-chars": (e) => e.transposeChars(),
  "upcase-word": (e) => e.changeWord((word) => word.toUpperCase()),
  "downcase-word": (e) => e.changeWord((word) => word.toLowerCase()),
  "capitalize-word": (e) => e.changeWord(capitalize),
  "kill-line": (e) => e.killLine(),
  "kill-word": (e) => e.killWord(1),
  "backward-kill-word": (e) => e.killWord(-1),
  "kill-region": (e) => e.killRegion(),
  "kill-ring-save": (e) => e.copyRegion(),
  yank: (e) => e.yank(),
  "yank-pop": (e) => e.yankPop(),
  undo: (e) => e.undo(),
  "set-mark-command": (e) => e.toggleMark(),
  "exchange-point-and-mark": (e) => e.exchangePointAndMark(),
  "mark-whole-buffer": (e) => e.markWholeBuffer(),
  "keyboard-quit": (e) => e.quit(),
  "isearch-forward": (e) => e.startSearch(false),
  "isearch-backward": (e) => e.startSearch(true),
  "save-buffer": (e) => e.save(),
  "start-kbd-macro": (e) => e.startMacro(),
  "end-kbd-macro": (e) => e.endMacro(2),
  "end-or-call-kbd-macro": (e) => e.endOrCallMacro(),
  "call-last-kbd-macro": (e) => e.callMacro(),
};

const BINDINGS: Record<string, string> = {
  "C-f": "forward-char",
  "C-b": "backward-char",
  "C-n": "next-line",
  "C-p": "previous-line",
  "C-a": "move-beginning-of-line",
  "C-e": "move-end-of-line",
  "M-f": "forward-word",
  "M-b": "backward-word",
  "C-v": "scroll-up-command",
  "M-v": "scroll-down-command",
  "M-<": "beginning-of-buffer",
  "M->": "end-of-buffer",
  "C-l": "recenter-top-bottom",
  RET: "newline",
  "C-d": "delete-char",
  "<delete>": "delete-char",
  DEL: "delete-backward-char",
  "C-t": "transpose-chars",
  "M-u": "upcase-word",
  "M-l": "downcase-word",
  "M-c": "capitalize-word",
  "C-k": "kill-line",
  "M-d": "kill-word",
  "M-DEL": "backward-kill-word",
  "C-w": "kill-region",
  "M-w": "kill-ring-save",
  "C-y": "yank",
  "M-y": "yank-pop",
  "C-/": "undo",
  "C-_": "undo",
  "C-x u": "undo",
  "C-SPC": "set-mark-command",
  "C-@": "set-mark-command",
  // Not in Emacs. A way out when the system keeps C-SPC for itself.
  "C-2": "set-mark-command",
  "C-x C-x": "exchange-point-and-mark",
  "C-x h": "mark-whole-buffer",
  "C-g": "keyboard-quit",
  "C-s": "isearch-forward",
  "C-r": "isearch-backward",
  "C-x C-s": "save-buffer",
  "C-x (": "start-kbd-macro",
  "C-x )": "end-kbd-macro",
  "C-x e": "call-last-kbd-macro",
  "<f3>": "start-kbd-macro",
  "<f4>": "end-or-call-kbd-macro",
};
