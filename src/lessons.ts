export type ValidationContext = {
  text: string;
  history: string[];
  selectionFrom: number;
  selectionTo: number;
};

export type Lesson = {
  title: string;
  explanation: string;
  task: string;
  buffer: string;
  initialCursor?: number;
  hints: string[];
  validate: (context: ValidationContext) => boolean;
  success: string;
};

const textIs = (text: string) => ({ text: current }: ValidationContext) => current === text;
const includes = (text: string) => ({ text: current }: ValidationContext) => current.includes(text);
const used = (command: string, extra: (context: ValidationContext) => boolean = () => true) =>
  ({ history, ...context }: ValidationContext) => history.includes(command) && extra({ history, ...context });

export const lessons: Lesson[] = [
  { title: "Move by character", explanation: "Emacs movement is made of small, composable commands. Practice moving the caret without touching the mouse.", task: "Move to the final character.", buffer: "dojo", hints: ["C-f forward", "C-b backward"], validate: used("C-f", ({ selectionFrom, text }) => selectionFrom === text.length), success: "Nice. Small movements are the foundation." },
  { title: "Find the line edges", explanation: "Jump across a line instantly with the beginning and end commands.", task: "Move to the end of the line.", buffer: "A quiet line.", hints: ["C-a beginning", "C-e end"], validate: used("C-e", ({ selectionFrom, text }) => selectionFrom === text.length), success: "Exactly. You are at the line edge." },
  { title: "Move by word", explanation: "Meta movement travels in word-sized steps, preserving your sense of place in prose.", task: "Move the caret to the start of “editor”.", buffer: "Practice the editor", initialCursor: 19, hints: ["⌥F / Esc F next word", "⌥B / Esc B previous word"], validate: used("M-b", ({ selectionFrom }) => selectionFrom === 13), success: "Word movement lets you cross text with confidence." },
  { title: "Across the buffer", explanation: "The buffer is the whole document. Reach either end with one command.", task: "Go to the beginning of the buffer.", buffer: "First line\nSecond line\nLast line", initialCursor: 31, hints: ["M-< beginning", "M-> end"], validate: used("M-<", ({ selectionFrom }) => selectionFrom === 0), success: "At the beginning. The whole buffer is yours." },
  { title: "Scroll with intent", explanation: "Scroll a screenful while keeping the caret in the document, just like Emacs.", task: "Scroll forward, then return to the beginning.", buffer: "One screen of notes.\nKeep reading down here.\nA third line.\nA fourth line.", hints: ["C-v page down", "M-v page up"], validate: used("M-v", ({ selectionFrom }) => selectionFrom === 0), success: "You can navigate long buffers without losing your place." },
  { title: "Set a mark", explanation: "A mark plus movement creates an active region. The editor shows the selected text as you extend it.", task: "Select the word “region”.", buffer: "A useful region here.", hints: ["C-SPC set mark", "M-f extend forward"], validate: ({ selectionFrom, selectionTo, history }) => history.includes("C-SPC") && history.includes("M-f") && selectionTo - selectionFrom === 6, success: "That highlighted span is an active region." },
  { title: "Delete a character", explanation: "Delete forward with C-d. The command acts exactly where the caret is.", task: "Delete the exclamation mark.", buffer: "Hello!", hints: ["C-e move to end", "C-d delete"], validate: used("C-d", textIs("Hello")), success: "Clean edit. C-d removes the next character." },
  { title: "Kill a line", explanation: "Killing is Emacs’ cut operation. C-k removes from the caret to the line end.", task: "Remove the second sentence.", buffer: "Keep this. Remove this.", initialCursor: 10, hints: ["C-k kill line"], validate: used("C-k", textIs("Keep this.")), success: "Killed text is remembered for yanking later." },
  { title: "Kill the region", explanation: "Select text, then C-w cuts the active region into the kill ring.", task: "Remove “draft ” from the sentence.", buffer: "This is a draft note.", initialCursor: 10, hints: ["C-SPC set mark, M-f extend", "C-w kill region"], validate: used("C-w", includes("This is a note.")), success: "The region is gone—and available to yank." },
  { title: "Yank it back", explanation: "C-y inserts the latest killed text at the caret. Cut, move, and paste.", task: "Move the word “dojo” to the end.", buffer: "dojo practice", hints: ["C-a, M-f, C-w", "C-e, C-y yank"], validate: used("C-y", textIs(" practicedojo")), success: "Yanked. The kill ring is a powerful pocket." },
  { title: "Change the case", explanation: "Case commands transform words in place, with the caret controlling the word.", task: "Make “calm” uppercase.", buffer: "A calm editor", initialCursor: 2, hints: ["M-u uppercase"], validate: used("M-u", includes("CALM")), success: "Case changed without retyping a thing." },
  { title: "Capitalize a word", explanation: "M-c capitalizes the word at or after the caret.", task: "Capitalize “focused”.", buffer: "stay focused", initialCursor: 5, hints: ["M-c capitalize"], validate: used("M-c", textIs("stay Focused")), success: "A precise transformation." },
  { title: "Lowercase a word", explanation: "M-l makes the next word lowercase, useful when normalizing text.", task: "Make “NOTES” lowercase.", buffer: "These are NOTES", initialCursor: 10, hints: ["M-l lowercase"], validate: used("M-l", textIs("These are notes")), success: "Lowercase is just one meta command away." },
  { title: "Search forward", explanation: "Incremental search moves the caret as you type a query. Press Enter to finish.", task: "Search for “target”.", buffer: "Find the target in this line.", hints: ["C-s search forward", "type target, Enter"], validate: used("C-s", ({ selectionFrom }) => selectionFrom === 9), success: "Found it. Search is movement with a question." },
  { title: "Search backward", explanation: "Reverse search starts at the caret and finds the previous match.", task: "Find the first “dojo”.", buffer: "dojo notes, dojo wins", hints: ["M-> end", "C-r search backward"], validate: used("C-r", ({ selectionFrom }) => selectionFrom === 0), success: "Reverse search brings earlier matches back into view." },
  { title: "Undo and redo the undo", explanation: "C-/ uses CodeMirror’s real history. Undo is itself undoable, so you can recover from an undo.", task: "Delete the original word, type “two”, undo it, then undo that undo.", buffer: "one", hints: ["C-a, C-k, type two", "C-/ undo, C-/ undo the undo"], validate: ({ text, history }) => text === "two" && history.filter((command) => command === "C-/").length >= 2, success: "History is a two-way street." },
  { title: "Edit a sentence", explanation: "Combine movement, killing, and yanking to reshape a sentence.", task: "Move “bright ” from the start to after “A ”.", buffer: "bright A dojo is.", hints: ["C-a, M-f, C-w", "M-f, C-y"], validate: used("C-y", textIs("A bright dojo is.")), success: "A multi-command edit, completed deliberately." },
  { title: "Polish a note", explanation: "Use search and case transformation together for a realistic finishing pass.", task: "Find “rough”, capitalize it, then remove the trailing “ draft”.", buffer: "A rough dojo note draft", hints: ["C-s rough, Enter", "M-c, C-e, C-w"], validate: ({ text, history }) => text === "A Rough dojo note" && history.includes("C-s") && history.includes("M-c") && history.includes("C-w"), success: "Polished. You combined search, transformation, and a kill." }
];
