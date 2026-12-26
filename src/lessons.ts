// Lesson data. To add a lesson, add an object to `lessons`; the tests check that
// its `solution` really solves it.
//
// "|" marks where point (the cursor) is in `text` and in `goal.text`.

export type Goal = {
  /** Expected buffer. With a "|", point has to be there too. */
  text?: string;
  /** Point has to be on the line with this text. */
  line?: string;
  /** Exact text of the active region. */
  region?: string;
  saved?: boolean;
  /** The buffer with the cursor. */
  buffer?: string;
  /** All open buffers, in any order. */
  open?: string[];
  /** The buffer in each window, from the top or from the left. */
  windows?: string[];
  /** The window with the cursor, counted from 0. */
  window?: number;
  /** The key that was looked up with `C-h k`. */
  asked?: string;
};

export type Step = {
  task: string;
  goal: Goal;
  /** Commands that must be used, so the step cannot be solved another way. */
  uses?: string[];
  /** Keys that solve the step, separated by spaces. Longer words are typed. */
  solution: string;
};

export type Lesson = {
  id: string;
  group: string;
  title: string;
  /** Text between backticks is shown as a key. */
  explanation: string;
  /** Keys that are new in this lesson. Older ones only appear in hints. */
  keys: { key: string; does: string }[];
  text: string;
  steps: Step[];
  hints: string[];
  success: string;
  killRing?: string[];
  /** Name of the file that `text` belongs to. */
  file?: string;
  /** Other files on the pretend disk. */
  files?: Record<string, string>;
  /** Which of those are already open. */
  open?: string[];
};

const PATH = [
  "The path starts here.",
  ...Array.from({ length: 13 }, (_, i) => `step ${i + 1}`),
  "A stone lamp stands beside the path.",
  ...Array.from({ length: 3 }, (_, i) => `step ${i + 14}`),
  "The gate is open.",
  ...Array.from({ length: 12 }, (_, i) => `step ${i + 17}`),
  "The path ends here.",
].join("\n");

const SCROLLS = [
  "The kettle hangs by the north door.",
  "Oil the north door once a month.",
  "Leave sandals at the south door.",
  "The south door stays open in summer.",
  "Bells are kept in the tall cabinet.",
  "Fold robes before the evening bell.",
].join("\n");

export const lessons: Lesson[] = [
  {
    id: "forward-char",
    group: "Moving",
    title: "One step forward",
    explanation:
      "`C-f` means: hold Ctrl and press f. The f stands for forward. The arrow keys and the mouse are switched off here, so your hands stay on the letters.",
    keys: [{ key: "C-f", does: "forward one character" }],
    text: "|a quiet dojo",
    steps: [{ task: "Move the cursor to the outlined letter.", goal: { text: "a qu|iet dojo" }, uses: ["forward-char"], solution: "C-f C-f C-f C-f" }],
    hints: ["Four steps forward."],
    success: "That is how Emacs moves: small commands you can repeat.",
  },
  {
    id: "backward-char",
    group: "Moving",
    title: "One step back",
    explanation: "`C-b` goes the other way. b stands for backward.",
    keys: [{ key: "C-b", does: "backward one character" }],
    text: "the door is open|",
    steps: [{ task: "Move back to the outlined letter.", goal: { text: "the door is o|pen" }, uses: ["backward-char"], solution: "C-b C-b C-b" }],
    hints: ["If you go too far, come back with `C-f`."],
    success: "Forward and back.",
  },
  {
    id: "lines",
    group: "Moving",
    title: "Up and down",
    explanation: "`C-n` goes to the next line, `C-p` to the previous one. The cursor tries to stay in the same column.",
    keys: [
      { key: "C-n", does: "next line" },
      { key: "C-p", does: "previous line" },
    ],
    text: "|mat\nbell\nstaff\nlantern\nkettle",
    steps: [
      { task: "Go down to “lantern”.", goal: { text: "mat\nbell\nstaff\n|lantern\nkettle" }, uses: ["next-line"], solution: "C-n C-n C-n" },
      { task: "Go back up to “bell”.", goal: { text: "mat\n|bell\nstaff\nlantern\nkettle" }, uses: ["previous-line"], solution: "C-p C-p" },
    ],
    hints: ["n for next, p for previous."],
    success: "With these four keys you can reach any place in a text.",
  },
  {
    id: "line-edges",
    group: "Moving",
    title: "Both ends of the line",
    explanation: "`C-e` jumps to the end of the line. `C-a` jumps to the start, like the a at the start of the alphabet.",
    keys: [
      { key: "C-e", does: "end of line" },
      { key: "C-a", does: "start of line" },
    ],
    text: "|the floor is swept",
    steps: [
      { task: "Type the missing full stop at the end of the line.", goal: { text: "the floor is swept.|" }, uses: ["move-end-of-line"], solution: "C-e ." },
      { task: "Return to the start of the line.", goal: { text: "|the floor is swept." }, uses: ["move-beginning-of-line"], solution: "C-a" },
    ],
    hints: ["Jump first, then type the character as usual."],
    success: "One key instead of eighteen.",
  },
  {
    id: "words",
    group: "Moving",
    title: "Word by word",
    explanation:
      "Ctrl moves by characters, Meta by words. `M-f` means: hold Alt (Option on a Mac) and press f. You can also tap Esc, let go, then press f.",
    keys: [
      { key: "M-f", does: "forward one word" },
      { key: "M-b", does: "backward one word" },
    ],
    text: "|breathe in slowly, then bow",
    steps: [
      { task: "Go to the end of “slowly”.", goal: { text: "breathe in slowly|, then bow" }, uses: ["forward-word"], solution: "M-f M-f M-f" },
      { task: "Go back to the start of “in”.", goal: { text: "breathe |in slowly, then bow" }, uses: ["backward-word"], solution: "M-b M-b" },
    ],
    hints: ["`M-f` stops after a word. `M-b` stops in front of one."],
    success: "Same letters, bigger steps.",
  },
  {
    id: "pages",
    group: "Moving",
    title: "Page by page",
    explanation: "`C-v` shows the next page and `M-v` the previous one. Two lines stay visible, so you keep your place.",
    keys: [
      { key: "C-v", does: "next page" },
      { key: "M-v", does: "previous page" },
    ],
    text: `|${PATH}`,
    steps: [
      { task: "Page down and put the cursor on “The gate is open.”", goal: { line: "The gate is open." }, uses: ["scroll-up-command"], solution: "C-v C-v C-n C-n" },
      { task: "Page back up and put the cursor on the line with the stone lamp.", goal: { line: "A stone lamp stands beside the path." }, uses: ["scroll-down-command"], solution: "M-v C-p C-p C-p" },
    ],
    hints: ["Page until you can see the line, then walk there with `C-n` or `C-p`."],
    success: "Pages for the distance, lines for the rest.",
  },
  {
    id: "buffer-edges",
    group: "Moving",
    title: "First and last",
    explanation: "Emacs calls an open text a buffer. `M->` jumps to its end, `M-<` to its beginning. On most keyboards both need Shift as well.",
    keys: [
      { key: "M->", does: "end of buffer" },
      { key: "M-<", does: "beginning of buffer" },
    ],
    text: `|${PATH}`,
    steps: [
      { task: "Jump to the very end.", goal: { text: `${PATH}|` }, uses: ["end-of-buffer"], solution: "M->" },
      { task: "Jump back to the very beginning.", goal: { text: `|${PATH}` }, uses: ["beginning-of-buffer"], solution: "M-<" },
    ],
    hints: ["Alt+Shift with the < or > key. Esc first, then < or >, works too."],
    success: "It takes one key, however long the text is.",
  },
  {
    id: "delete-char",
    group: "Editing",
    title: "Remove a letter",
    explanation: "`C-d` deletes the character under the cursor. `DEL`, the Backspace key, deletes the one before it.",
    keys: [
      { key: "C-d", does: "delete the character under the cursor" },
      { key: "DEL", does: "delete the character before it" },
    ],
    text: "|Sweeep the floor.\nLight thee lamp.",
    steps: [{ task: "Each line has one letter too many. Remove both.", goal: { text: "Sweep the floor.\nLight the lamp." }, uses: ["delete-char"], solution: "C-f C-f C-d C-n M-f M-f C-b C-d" }],
    hints: ["The words are “Sweep” and “the”.", "Move with `C-f`, `M-f` and `C-n`."],
    success: "Clean.",
  },
  {
    id: "transpose",
    group: "Editing",
    title: "Swap two letters",
    explanation: "`C-t` swaps the character under the cursor with the one before it. Made for typos like this one.",
    keys: [{ key: "C-t", does: "swap two characters" }],
    text: "|Close hte door.",
    steps: [{ task: "Turn “hte” into “the”.", goal: { text: "Close the door." }, uses: ["transpose-chars"], solution: "M-f C-f C-f C-t" }],
    hints: ["Put the cursor on the t of “hte”.", "Get there with `M-f`, then `C-f`."],
    success: "No deleting, no retyping.",
  },
  {
    id: "kill-word",
    group: "Editing",
    title: "Remove a word",
    explanation: "`M-d` removes everything up to the end of the word. `M-DEL` removes the word before the cursor.",
    keys: [
      { key: "M-d", does: "remove to the end of the word" },
      { key: "M-DEL", does: "remove the word before" },
    ],
    text: "|Bow very very deeply.",
    steps: [{ task: "One “very” is enough.", goal: { text: "Bow very deeply." }, solution: "M-f M-d" }],
    hints: ["Mind the spaces. After `M-f` the cursor is on a space, and `M-d` takes that space along."],
    success: "Ctrl for characters, Meta for words. The pattern holds.",
  },
  {
    id: "kill-line",
    group: "Editing",
    title: "Cut to the end of the line",
    explanation: "`C-k` removes everything from the cursor to the end of the line. Emacs calls this killing.",
    keys: [{ key: "C-k", does: "kill to the end of the line" }],
    text: "|Keep this line.\nKeep this part, but not this one.\nKeep this line too.",
    steps: [{ task: "Remove the second half of line two, starting at the comma.", goal: { text: "Keep this line.\nKeep this part\nKeep this line too." }, uses: ["kill-line"], solution: "C-n M-f M-f M-f C-k" }],
    hints: ["First put the cursor on the comma.", "`C-n`, then `M-f` three times."],
    success: "Killed text is not gone. You will get it back soon.",
  },
  {
    id: "undo",
    group: "Editing",
    title: "Undo, and undo the undo",
    explanation:
      "`C-/` undoes the last change. Press it again to go back further. Emacs has no separate redo: `C-g` ends the row of undos, and the next `C-/` then undoes the undo.",
    keys: [
      { key: "C-/", does: "undo" },
      { key: "C-g", does: "stop, cancel" },
    ],
    text: "|The kettle is on.",
    steps: [
      { task: "Kill the whole line.", goal: { text: "" }, solution: "C-k" },
      { task: "Bring it back.", goal: { text: "The kettle is on." }, uses: ["undo"], solution: "C-/" },
      { task: "Now undo the undo, so the line is gone again.", goal: { text: "" }, uses: ["keyboard-quit", "undo"], solution: "C-g C-/" },
    ],
    hints: ["`C-k` kills the line.", "For the last step: `C-g` once, then `C-/` once."],
    success: "Nothing is ever lost. `C-g` also cancels anything half finished, so remember it.",
  },
  {
    id: "yank",
    group: "Killing and yanking",
    title: "Move a line",
    explanation:
      "Killed text goes to the kill ring, and `C-y` yanks it back at the cursor. The first `C-k` takes the text of a line, the second takes the line break. Kills in a row are kept together.",
    keys: [{ key: "C-y", does: "yank the last kill" }],
    text: "|2. Breathe.\n1. Bow.\n3. Begin.",
    steps: [{ task: "Put the lines in the right order.", goal: { text: "1. Bow.\n2. Breathe.\n3. Begin." }, uses: ["yank"], solution: "C-k C-k C-n C-y" }],
    hints: ["Kill the first line completely, move down one line, yank.", "`C-k` `C-k` `C-n` `C-y`"],
    success: "Kill and yank are what other programs call cut and paste.",
  },
  {
    id: "mark",
    group: "Killing and yanking",
    title: "Mark a region",
    explanation: "`C-SPC` sets the mark. From there, every movement stretches the region between mark and cursor. `C-g` lets go of it.",
    keys: [{ key: "C-SPC", does: "set the mark" }],
    text: "|Choose the middle way today.",
    steps: [{ task: "Select exactly “middle way”.", goal: { region: "middle way" }, uses: ["set-mark-command"], solution: "M-f M-f C-f C-SPC M-f M-f" }],
    hints: ["Go to the m first, then set the mark, then move.", "`M-f` moves by words, `C-f` over the space."],
    success: "Any movement can select. You will not need new keys for that.",
  },
  {
    id: "kill-region",
    group: "Killing and yanking",
    title: "Kill the region",
    explanation: "`C-w` kills everything between mark and cursor.",
    keys: [{ key: "C-w", does: "kill the region" }],
    text: "|The bell (which is old and loud) rings at dawn.",
    steps: [{ task: "Remove the brackets and what is in them. Leave one space.", goal: { text: "The bell rings at dawn." }, uses: ["kill-region"], solution: "M-f M-f C-SPC M-f M-f M-f M-f M-f C-f C-w" }],
    hints: ["Set the mark right after “bell”, then move behind the closing bracket.", "`C-SPC` sets the mark."],
    success: "Mark, move, kill.",
  },
  {
    id: "copy",
    group: "Killing and yanking",
    title: "Copy without killing",
    explanation: "`M-w` copies the region to the kill ring and leaves the text where it is.",
    keys: [{ key: "M-w", does: "copy the region" }],
    text: "|Teacher: hai!\nStudent: ",
    steps: [{ task: "Let the student answer “hai!” too. Copy it, do not type it.", goal: { text: "Teacher: hai!\nStudent: hai!" }, uses: ["kill-ring-save", "yank"], solution: "M-f C-f C-f C-SPC C-e M-w C-n C-y" }],
    hints: ["Set the mark in front of “hai!” and go to the end of the line.", "Then `M-w`, next line, `C-y`."],
    success: "`C-w` takes, `M-w` copies, `C-y` puts back.",
  },
  {
    id: "yank-pop",
    group: "Killing and yanking",
    title: "Older kills",
    explanation:
      "The kill ring remembers more than one kill. Right after `C-y`, press `M-y` to swap the yanked text for the one before it. Three colours are in the ring already: black, brown and white. Black is the newest.",
    keys: [{ key: "M-y", does: "swap for an older kill" }],
    text: "|New student, belt: ",
    killRing: ["black", "brown", "white"],
    steps: [{ task: "Yank “white” at the end of the line.", goal: { text: "New student, belt: white" }, uses: ["yank-pop"], solution: "C-e C-y M-y M-y" }],
    hints: ["Go to the end, yank, then keep pressing `M-y`."],
    success: "It is a ring: after the oldest kill comes the newest again.",
  },
  {
    id: "search",
    group: "Searching",
    title: "Search forward",
    explanation:
      "`C-s` starts a search, and the cursor jumps while you type. Press `C-s` again for the next match and `RET` (Enter) to stop there. `C-g` takes you back to where you started.",
    keys: [
      { key: "C-s", does: "search, next match" },
      { key: "RET", does: "end the search" },
    ],
    text: `|${SCROLLS}`,
    steps: [
      { task: "Search for “sandals” and end the search there.", goal: { text: SCROLLS.replace("sandals", "sandals|") }, uses: ["isearch-forward"], solution: "C-s sandals RET" },
      { task: "Search for “bell” and stop at the last one.", goal: { text: SCROLLS.replace("evening bell", "evening bell|") }, uses: ["isearch-repeat-forward"], solution: "C-s bell C-s RET" },
    ],
    hints: ["You rarely need to type the whole word. Watch the cursor.", "“Bells” matches as well, so press `C-s` once more."],
    success: "Search is the fastest way to move in a long text.",
  },
  {
    id: "search-backward",
    group: "Searching",
    title: "Search backward",
    explanation: "`C-r` searches towards the beginning and stops in front of the match.",
    keys: [{ key: "C-r", does: "search backward" }],
    text: `${SCROLLS}|`,
    steps: [{ task: "From the end, search back to the first “door”.", goal: { text: SCROLLS.replace("door", "|door") }, uses: ["isearch-backward"], solution: "C-r door C-r C-r C-r RET" }],
    hints: ["Keep pressing `C-r` until you reach the first line, then `RET`."],
    success: "`C-s` and `C-r` can be mixed in the same search.",
  },
  {
    id: "search-region",
    group: "Searching",
    title: "Select by searching",
    explanation: "Searching is a movement, so it can stretch a region too. Set the mark, search for the place where the region should end, press `RET`.",
    keys: [],
    text: "|Practice daily but only when it rains and never alone. Rest well.",
    steps: [{ task: "Make it say “Practice daily. Rest well.”", goal: { text: "Practice daily. Rest well." }, uses: ["set-mark-command", "isearch-forward", "kill-region"], solution: "M-f M-f C-SPC C-s alone RET C-w" }],
    hints: ["Set the mark right after “daily”.", "Then `C-s`, type “alone”, `RET`, and kill the region with `C-w`."],
    success: "This is where the small commands start to work together.",
  },
  {
    id: "goto-line",
    group: "Searching",
    title: "Go to a line",
    explanation:
      "Error messages often name a line. `M-g g` asks for the number at the bottom of the window, in the echo area. Type it there and press `RET`. The bar below the text shows where you are: L1 is line 1.",
    keys: [{ key: "M-g g", does: "go to a line by number" }],
    text: `|${PATH}`,
    steps: [{ task: "The gate is on line 19. Go there.", goal: { line: "The gate is open." }, uses: ["goto-line"], solution: "M-g g 19 RET" }],
    hints: ["Hold Alt and press g. Let go of both, then press g again.", "`M-g` `g`, then 19, then `RET`."],
    success: "Emacs asks many questions down there. `C-g` gets you out of any of them.",
  },
  {
    id: "query-replace",
    group: "Searching",
    title: "Search and replace",
    explanation:
      "`M-%` asks what to replace and with what. Then it stops at every match: `y` replaces it, `n` skips it, `!` replaces all the rest. It starts at the cursor, not at the top. The % needs Shift.",
    keys: [{ key: "M-%", does: "replace, and ask each time" }],
    text: "|Wash the red cup.\nKeep the red door.\nFill the red cup.\nDry the red cup.",
    steps: [
      { task: "Make every red cup blue. The door stays red.", goal: { text: "Wash the blue cup.\nKeep the red door.\nFill the blue cup.\nDry the blue cup." }, uses: ["query-replace"], solution: "M-% red RET blue RET y n y y" },
      { task: "Go back to the top and turn every “cup” into “bowl”, all at once.", goal: { text: "Wash the blue bowl.\nKeep the red door.\nFill the blue bowl.\nDry the blue bowl." }, uses: ["query-replace"], solution: "M-< M-% cup RET bowl RET !" },
    ],
    hints: ["`M-%`, then red, `RET`, blue, `RET`. Now answer with `y` or `n`.", "`M-<` goes to the top. After the second `RET`, press `!`."],
    success: "One by one when it matters, all at once when it does not.",
  },
  {
    id: "case",
    group: "Power moves",
    title: "Upper and lower case",
    explanation: "Three commands change the case of the next word and move past it: `M-c` capitalizes, `M-u` makes it uppercase, `M-l` lowercase.",
    keys: [
      { key: "M-c", does: "Capitalize" },
      { key: "M-u", does: "UPPERCASE" },
      { key: "M-l", does: "lowercase" },
    ],
    text: "|tokyo dojo\nnhk radio\nQUIET please",
    steps: [{ task: "Fix the first word of each line: “Tokyo”, “NHK”, “quiet”.", goal: { text: "Tokyo dojo\nNHK radio\nquiet please" }, uses: ["capitalize-word", "upcase-word", "downcase-word"], solution: "M-c C-n C-a M-u C-n C-a M-l" }],
    hints: ["The cursor has to be in front of the word.", "`C-n`, then `C-a`, takes you to the start of the next line."],
    success: "No retyping.",
  },
  {
    id: "exchange",
    group: "Power moves",
    title: "The other end",
    explanation: "A region has two ends, and you only move one of them. `C-x C-x` swaps mark and cursor, so you can adjust the other end. Hold Ctrl and press x twice.",
    keys: [{ key: "C-x C-x", does: "swap mark and cursor" }],
    text: "|Keep a calm mind.",
    steps: [
      { task: "Select “calm mind”, starting at the c.", goal: { region: "calm mind" }, uses: ["set-mark-command"], solution: "M-f M-f C-f C-SPC M-f M-f" },
      { task: "Without starting over, include the “a ” as well.", goal: { region: "a calm mind" }, uses: ["exchange-point-and-mark"], solution: "C-x C-x M-b" },
    ],
    hints: ["`C-SPC` in front of “calm”, then `M-f` twice.", "After the swap, go back one word with `M-b`."],
    success: "Keys that start with `C-x` belong to a second, larger set of commands.",
  },
  {
    id: "macro",
    group: "Power moves",
    title: "Let Emacs repeat it",
    explanation:
      "`F3` starts recording your keys, `F4` stops. After that, every `F4` plays them back. If your F keys do something else: `C-x (` starts, `C-x )` stops, `C-x e` plays.",
    keys: [
      { key: "F3", does: "start recording" },
      { key: "F4", does: "stop, then play" },
    ],
    text: "|bow\nkneel\nbreathe\nstand\n",
    steps: [{ task: "Put “- ” in front of all four lines. Record it once, then play it.", goal: { text: "- bow\n- kneel\n- breathe\n- stand\n" }, uses: ["*macro"], solution: "<f3> - SPC C-n C-a <f4> <f4> <f4> <f4>" }],
    hints: ["End the recording at the start of the next line, so that every playback begins in the right place.", "Record: `-` `SPC` `C-n` `C-a`"],
    success: "Do it once, let Emacs do the rest.",
  },
  {
    id: "final",
    group: "Power moves",
    title: "Tidy up the rules",
    explanation: "Everything together. Take any route you like, then save with `C-x C-s`.",
    keys: [{ key: "C-x C-s", does: "save" }],
    text: "|dojo rules\n\n3. Rest well.\n1. Bow at teh door.\n2. Sweep the the floor.\n",
    steps: [
      {
        task: "Capitalize the title, sort the rules, fix “teh” and the doubled “the”. Then save.",
        goal: { text: "Dojo rules\n\n1. Bow at the door.\n2. Sweep the floor.\n3. Rest well.\n", saved: true },
        solution: "M-c C-n C-n C-a C-k C-k M-> C-y M-< C-s teh RET C-b C-t C-s the SPC the RET M-DEL DEL C-x C-s",
      },
    ],
    hints: [
      "Title: `M-c`. Third rule: kill the line twice with `C-k`, then yank it at the end with `C-y`.",
      "“teh”: put the cursor on the h and press `C-t`. The doubled word: `M-d`.",
      "When the text is right, `C-x C-s` finishes the lesson.",
    ],
    success: "You can edit any text now. What is left: files, windows, and finding things out yourself.",
  },
  {
    id: "find-file",
    group: "Files and buffers",
    title: "Open a file",
    explanation: "`C-x C-f` asks for a file. You rarely need to type the whole name: `TAB` completes it as far as it can.",
    keys: [
      { key: "C-x C-f", does: "open a file" },
      { key: "TAB", does: "complete the name" },
    ],
    file: "notes.txt",
    text: "|The tea recipe is in recipe-for-green-tea.txt.",
    files: { "recipe-for-green-tea.txt": "Boil the water.\nLet it cool a little.\nPour the tea", "rules.txt": "Bow at the door." },
    steps: [
      { task: "Open recipe-for-green-tea.txt.", goal: { buffer: "recipe-for-green-tea.txt" }, uses: ["find-file"], solution: "C-x C-f re TAB RET" },
      { task: "Add the missing full stop at the very end and save.", goal: { buffer: "recipe-for-green-tea.txt", text: "Boil the water.\nLet it cool a little.\nPour the tea.", saved: true }, uses: ["save-buffer"], solution: "M-> . C-x C-s" },
    ],
    hints: ["`C-x C-f`, type “re”, then `TAB` and `RET`.", "`M->` goes to the end. `C-x C-s` saves."],
    success: "Two stars in the bar below the text mean there is something to save.",
  },
  {
    id: "new-file",
    group: "Files and buffers",
    title: "Start a new file",
    explanation: "There is no separate command for a new file. Open a name that does not exist yet, write, and save. Only saving creates the file.",
    keys: [],
    file: "notes.txt",
    text: "|Idea: write a haiku about the old pond.",
    steps: [
      { task: "Open a new file called haiku.txt.", goal: { buffer: "haiku.txt" }, uses: ["find-file"], solution: "C-x C-f haiku.txt RET" },
      { task: "Write “old pond” in it and save.", goal: { buffer: "haiku.txt", text: "old pond", saved: true }, uses: ["save-buffer"], solution: "old SPC pond C-x C-s" },
    ],
    hints: ["The same key that opens files: `C-x C-f`.", "Type the text, then `C-x C-s`."],
    success: "Opening and creating are the same thing.",
  },
  {
    id: "switch-buffer",
    group: "Files and buffers",
    title: "Switch between buffers",
    explanation:
      "Every open file has its own buffer, also when you cannot see it. `C-x b` switches to another one by name, and `TAB` works here too. With an empty answer, `RET` alone takes you to the one you used last.",
    keys: [{ key: "C-x b", does: "switch to another buffer" }],
    file: "letter.txt",
    text: "|Dear Master ",
    files: { "names.txt": "Hanako", "songs.txt": "Sakura", "news.txt": "It snowed." },
    open: ["songs.txt", "names.txt", "news.txt"],
    steps: [
      { task: "Switch to names.txt.", goal: { buffer: "names.txt" }, uses: ["switch-to-buffer"], solution: "C-x b na TAB RET" },
      { task: "Copy the name, go back to the letter and put it at the end of the line.", goal: { buffer: "letter.txt", text: "Dear Master Hanako" }, uses: ["switch-to-buffer", "yank"], solution: "C-SPC C-e M-w C-x b RET C-e C-y" },
    ],
    hints: ["`C-x b`, type “na”, `TAB`, `RET`.", "Copy with `C-SPC` `C-e` `M-w`. Then `C-x b` `RET`, `C-e`, `C-y`."],
    success: "All buffers share one kill ring, so you can carry text between files.",
  },
  {
    id: "kill-buffer",
    group: "Files and buffers",
    title: "Close a buffer",
    explanation: "`C-x k` closes a buffer. `RET` alone means the one you are looking at. You can also type the name of another one. The file stays on the disk.",
    keys: [{ key: "C-x k", does: "close a buffer" }],
    file: "old-list.txt",
    text: "|This list is done.",
    files: { "letter.txt": "Dear Master Hanako", "old-draft.txt": "Dear Sir or Madam" },
    open: ["letter.txt", "old-draft.txt"],
    steps: [
      { task: "Close this buffer.", goal: { open: ["letter.txt", "old-draft.txt"] }, uses: ["kill-buffer"], solution: "C-x k RET" },
      { task: "Close old-draft.txt as well, without switching to it.", goal: { open: ["letter.txt"], buffer: "letter.txt" }, uses: ["kill-buffer"], solution: "C-x k old TAB RET" },
    ],
    hints: ["`C-x k`, then `RET`.", "`C-x k`, type “old”, `TAB`, `RET`."],
    success: "If there are unsaved changes, Emacs asks before it closes anything.",
  },
  {
    id: "windows",
    group: "Windows",
    title: "Two windows",
    explanation: "Emacs can show two places at once. `C-x 2` splits the window into an upper and a lower one. `C-x o` moves to the other one. `C-x 1` leaves only the one you are in.",
    keys: [
      { key: "C-x 2", does: "split, one above the other" },
      { key: "C-x o", does: "other window" },
      { key: "C-x 1", does: "only this window" },
    ],
    file: "path.txt",
    text: `|${PATH}`,
    steps: [
      { task: "Split the window.", goal: { windows: ["path.txt", "path.txt"] }, uses: ["split-window-below"], solution: "C-x 2" },
      { task: "Move to the lower window and jump to the end of the text there.", goal: { window: 1, text: `${PATH}|` }, uses: ["other-window"], solution: "C-x o M->" },
      { task: "Go back to the upper window and make it the only one.", goal: { windows: ["path.txt"], line: "The path starts here." }, uses: ["other-window", "delete-other-windows"], solution: "C-x o C-x 1" },
    ],
    hints: ["Let go of Ctrl before you press 2, o or 1.", "`C-x o` always goes to the other window, whichever that is."],
    success: "Same buffer, two places. A change in one shows up in the other.",
  },
  {
    id: "side-by-side",
    group: "Windows",
    title: "Side by side",
    explanation: "`C-x 3` splits the window into left and right, which is handy for comparing. Each window can show its own buffer. `C-x 0` closes the window you are in. The buffer stays open.",
    keys: [
      { key: "C-x 3", does: "split, side by side" },
      { key: "C-x 0", does: "close this window" },
    ],
    file: "copy.txt",
    text: "|one bell\nto bows\nthree breaths",
    files: { "original.txt": "one bell\ntwo bows\nthree breaths" },
    open: ["original.txt"],
    steps: [
      { task: "Split side by side and show original.txt on the right.", goal: { windows: ["copy.txt", "original.txt"] }, uses: ["split-window-right", "other-window"], solution: "C-x 3 C-x o C-x b RET" },
      { task: "Close the right window.", goal: { windows: ["copy.txt"] }, uses: ["delete-window"], solution: "C-x 0" },
      { task: "What was different? Correct copy.txt.", goal: { buffer: "copy.txt", text: "one bell\ntwo bows\nthree breaths" }, solution: "M-f M-f M-f C-b w" },
    ],
    hints: ["`C-x 3`, `C-x o`, then `C-x b` and `RET`.", "Close the window with `C-x 0`.", "Line two should say “two”."],
    success: "2 for below, 3 for beside, 1 for only one, 0 for none of this.",
  },
  {
    id: "describe-key",
    group: "Finding out",
    title: "Ask what a key does",
    explanation: "Emacs explains itself. Press `C-h k` and then any key, and a help window tells you what it does. Try it with a key you have not learned here.",
    keys: [{ key: "C-h k", does: "what does this key do?" }],
    file: "poem.txt",
    text: "First snow.|Even the crow is quiet.",
    steps: [
      { task: "Ask Emacs what `C-o` does.", goal: { asked: "C-o" }, uses: ["describe-key"], solution: "C-h k C-o" },
      { task: "Close the help window.", goal: { windows: ["poem.txt"] }, solution: "C-x 1" },
      { task: "Now use `C-o` to put the second sentence on its own line.", goal: { text: "First snow.\nEven the crow is quiet." }, uses: ["open-line"], solution: "C-o" },
    ],
    hints: ["`C-h`, let go, k, then `C-o`.", "`C-x 1` keeps only the window you are in.", "The cursor is in the right place already."],
    success: "You just learned a key without a lesson. That works for every key.",
  },
  {
    id: "by-name",
    group: "Finding out",
    title: "Commands by name",
    explanation: "Emacs has far more commands than keys. `M-x` runs any of them by name, and `TAB` completes it. `C-x h` selects the whole buffer.",
    keys: [
      { key: "M-x", does: "run a command by name" },
      { key: "C-x h", does: "select everything" },
    ],
    file: "students.txt",
    text: "|Mika\nYuki\nAoi\nRen\nHana",
    steps: [{ task: "Sort the names. The command is called sort-lines and works on the region.", goal: { text: "Aoi\nHana\nMika\nRen\nYuki" }, uses: ["sort-lines"], solution: "C-x h M-x sort TAB RET" }],
    hints: ["Select everything first with `C-x h`.", "`M-x`, type “sort”, `TAB`, `RET`."],
    success: "If you can guess the name, you can run it.",
  },
  {
    id: "exam",
    group: "Finding out",
    title: "An evening with guests",
    explanation: "The last one. Two files, two windows, and everything you know. Take your time.",
    keys: [],
    file: "welcome.txt",
    text: "Welcome to the dojo!\n|",
    files: { "guests.txt": "Ms. Sato\nMr. Mori\nMs. Abe" },
    steps: [
      { task: "Split the window and open guests.txt in the lower one.", goal: { windows: ["welcome.txt", "guests.txt"], window: 1 }, solution: "C-x 2 C-x o C-x C-f gu TAB RET" },
      { task: "Remove every “Ms. ” and “Mr. ”, sort the names and save.", goal: { buffer: "guests.txt", text: "Abe\nMori\nSato", saved: true }, solution: "M-d C-d C-d C-e C-f M-d C-d C-d C-e C-f M-d C-d C-d C-x h M-x sort TAB RET C-x C-s" },
      { task: "Copy the names under the welcome line in welcome.txt and save.", goal: { buffer: "welcome.txt", text: "Welcome to the dojo!\nAbe\nMori\nSato", saved: true }, uses: ["yank"], solution: "C-x h M-w C-x o C-y C-x C-s" },
      { task: "Leave only this window open.", goal: { windows: ["welcome.txt"] }, solution: "C-x 1" },
    ],
    hints: [
      "`C-x 2`, `C-x o`, `C-x C-f`.",
      "`M-d` removes a word, `C-d` a character. Then `C-x h`, `M-x` sort-lines, `C-x C-s`.",
      "`C-x h` and `M-w` copy everything. `C-x o`, then `C-y`.",
      "`C-x 1`",
    ],
    success: "The dojo is yours. Open the real Emacs now. `C-h t` starts its own tutorial, and most of it will look familiar.",
  },
];

export function parsePoint(marked: string): { text: string; point: number | null } {
  const point = marked.indexOf("|");
  return { text: marked.replace("|", ""), point: point < 0 ? null : point };
}

/** Splits a solution into single keys: "C-s the RET" -> C-s, t, h, e, RET. */
export function solutionKeys(solution: string): string[] {
  const isKey = (token: string) => /^([CM]-.+|<.+>|RET|SPC|DEL|ESC|TAB)$/.test(token);
  return solution.split(" ").flatMap((token) => (isKey(token) ? [token] : [...token]));
}
