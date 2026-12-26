import type { Emacs, Window } from "./emacs";

/** Draws all windows. They are plain HTML: nothing in them is editable. */
export function drawWindows(root: HTMLElement, emacs: Emacs, target: number | null): void {
  root.dataset.split = emacs.split;
  root.replaceChildren(
    ...emacs.windows.map((window) => {
      const selected = window === emacs.window;
      const node = document.createElement("div");
      node.className = `window ${selected ? "selected" : ""}`;
      node.append(drawText(emacs, window, selected ? target : null), drawModeline(emacs, window));
      return node;
    }),
  );
  root.querySelector(".point")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function drawModeline(emacs: Emacs, { buffer, point }: Window): HTMLElement {
  const { name, text, savedText, markActive } = buffer;
  const selected = buffer === emacs.buffer;
  const changed = savedText !== null && text !== savedText;
  const states = [markActive && "Region", emacs.isRecording && "Recording", selected && emacs.search && "Isearch"].filter(Boolean);
  const before = text.slice(0, point).split("\n");

  const node = document.createElement("div");
  node.className = "modeline";
  const label = document.createElement("span");
  label.textContent = `${changed ? "**" : "--"}  ${name}  (${states.join(" ") || "Text"})`;
  const position = document.createElement("span");
  position.textContent = `L${before.length} C${before.at(-1)!.length}`;
  node.append(label, position);
  return node;
}

function drawText(emacs: Emacs, window: Window, target: number | null): HTMLElement {
  const selected = window === emacs.window;
  const { buffer, point, top } = window;
  const lines = buffer.text.split("\n");
  const region = selected ? emacs.region : null;
  const match = selected ? emacs.match : null;
  const matches = selected ? findMatches(buffer.text, emacs.searchQuery) : [];
  const inside = (range: { from: number; to: number } | null, at: number) =>
    range !== null && at >= range.from && at < range.to;
  // While Emacs asks something, the cursor is in the echo area.
  const pointClass = selected && !emacs.prompt ? "point" : "resting-point";

  let position = lines.slice(0, top).reduce((sum, line) => sum + line.length + 1, 0);
  const rows = lines.slice(top, top + emacs.rows).map((line) => {
    const row = document.createElement("div");
    row.className = "row";
    // One extra cell for the line break, where the cursor can stand as well.
    for (const char of [...line.split(""), "\n"]) {
      const classes = [
        inside(region, position) && "region",
        matches.some((range) => inside(range, position)) && "lazy-match",
        inside(match, position) && "match",
        position === target && position !== point && "target",
        position === point && pointClass,
      ].filter(Boolean);
      appendCell(row, char === "\n" ? " " : char, classes.join(" "));
      position++;
    }
    return row;
  });
  const node = document.createElement("div");
  node.className = "text";
  node.append(...rows);
  return node;
}

/** Neighbouring characters with the same look share one element. */
function appendCell(row: HTMLElement, char: string, className: string): void {
  const last = row.lastElementChild;
  if (last && last.className === className) {
    last.textContent += char;
    return;
  }
  const cell = document.createElement("span");
  cell.className = className;
  cell.textContent = char;
  row.append(cell);
}

function findMatches(text: string, query: string): { from: number; to: number }[] {
  if (!query) return [];
  const haystack = query === query.toLowerCase() ? text.toLowerCase() : text;
  const found = [];
  for (let at = haystack.indexOf(query); at >= 0; at = haystack.indexOf(query, at + query.length)) {
    found.push({ from: at, to: at + query.length });
  }
  return found;
}
