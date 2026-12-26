import type { Emacs } from "./emacs";

/** Draws the visible lines. The buffer is plain HTML: nothing in it is editable. */
export function drawBuffer(root: HTMLElement, emacs: Emacs, target: number | null): void {
  const { region, match, searchQuery } = emacs;
  const matches = findMatches(emacs.text, searchQuery);
  const inside = (range: { from: number; to: number } | null, at: number) =>
    range !== null && at >= range.from && at < range.to;

  let position = emacs.lines.slice(0, emacs.top).reduce((sum, line) => sum + line.length + 1, 0);
  const rows = emacs.lines.slice(emacs.top, emacs.top + emacs.rows).map((line) => {
    const row = document.createElement("div");
    row.className = "row";
    // One extra cell for the line break, where the cursor can stand as well.
    for (const char of [...line.split(""), "\n"]) {
      const classes = [
        inside(region, position) && "region",
        matches.some((range) => inside(range, position)) && "lazy-match",
        inside(match, position) && "match",
        position === target && position !== emacs.point && "target",
        position === emacs.point && "point",
      ].filter(Boolean);
      appendCell(row, char === "\n" ? " " : char, classes.join(" "));
      position++;
    }
    return row;
  });
  root.replaceChildren(...rows);
  root.querySelector(".point")?.scrollIntoView({ block: "nearest", inline: "nearest" });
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
