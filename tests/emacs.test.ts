import { describe, expect, it } from "vitest";
import { Emacs } from "../src/emacs";
import { solutionKeys } from "../src/lessons";

function run(text: string, keys: string, killRing: string[] = []): Emacs {
  const point = text.indexOf("|");
  const emacs = new Emacs({ text: text.replace("|", ""), point: Math.max(0, point), killRing });
  for (const key of solutionKeys(keys)) emacs.press(key);
  return emacs;
}
const show = (emacs: Emacs) => `${emacs.text.slice(0, emacs.point)}|${emacs.text.slice(emacs.point)}`;

describe("movement", () => {
  it("never selects without a mark", () => {
    for (const keys of ["C-f", "C-e", "M-f", "C-n", "M->"]) expect(run("|one two\nthree", keys).region).toBeNull();
  });
  it("needs exactly one key per character", () => expect(show(run("|dojo", "C-f C-f C-f C-f"))).toBe("dojo|"));
  it("keeps the column across a short line", () => expect(show(run("abcd|e\nx\nabcde", "C-n C-n"))).toBe("abcde\nx\nabcd|e"));
  it("stops at the edges", () => {
    expect(run("|a", "C-b").echo).toBe("Beginning of buffer");
    expect(run("a|", "C-f").echo).toBe("End of buffer");
  });
});

describe("Meta", () => {
  it("accepts ESC as a prefix", () => expect(show(run("|one two", "ESC f"))).toBe("one| two"));
  it("quits on ESC ESC ESC", () => expect(run("|one", "ESC ESC ESC").echo).toBe("Quit"));
  it("works inside a longer sequence", () => expect(run("|one", "C-x ESC f").echo).toBe("C-x M-f is undefined"));
});

describe("undo", () => {
  it("restores a replaced word in order", () => {
    expect(run("|one", "M-d two C-/").text).toBe("");
    expect(run("|one", "M-d two C-/ C-/").text).toBe("one");
    expect(run("|one", "M-d two C-/ C-/ C-/").echo).toBe("No further undo information");
  });
  it("undoes the undo after C-g", () => expect(run("|one", "M-d C-/ C-g C-/").text).toBe(""));
});

describe("kill ring", () => {
  it("joins kills in a row", () => expect(run("|a\nb", "C-k C-k C-y C-y").text).toBe("a\na\nb"));
  it("keeps separate kills apart", () => expect(run("|a b", "M-d C-f M-d C-y").text).toBe(" b"));
  it("joins backward kills in front", () => expect(run("one two|", "M-DEL M-DEL C-y").text).toBe("one two"));
  it("refuses M-y without C-y", () => expect(run("|a", "M-y", ["x", "y"]).text).toBe("a"));
  it("kills without a region only if a mark is set", () => expect(run("|a", "C-w").echo).toMatch(/mark is not set/));
});

describe("region", () => {
  it("stretches with movement and ends on edit", () => {
    const emacs = run("|one two", "C-SPC M-f");
    expect(emacs.region).toEqual({ from: 0, to: 3 });
    emacs.press("x");
    expect(emacs.region).toBeNull();
    expect(emacs.text).toBe("onex two");
  });
  it("can be set with C-@ and C-2", () => {
    expect(run("|one", "C-@ C-f").region).toEqual({ from: 0, to: 1 });
    expect(run("|one", "C-2 C-f").region).toEqual({ from: 0, to: 1 });
  });
  it("survives M->", () => expect(run("|one", "C-SPC M->").region).toEqual({ from: 0, to: 3 }));
});

describe("search", () => {
  it("moves while typing, repeats and wraps", () => {
    expect(show(run("|ab ab ab", "C-s ab"))).toBe("ab| ab ab");
    expect(show(run("|ab ab ab", "C-s ab C-s C-s"))).toBe("ab ab ab|");
    expect(run("|ab ab ab", "C-s ab C-s C-s C-s").echo).toBe("Failing I-search: ab");
    expect(show(run("|ab ab ab", "C-s ab C-s C-s C-s C-s"))).toBe("ab| ab ab");
  });
  it("flips to the other side when the direction changes", () => expect(show(run("|ab ab", "C-s ab C-r"))).toBe("|ab ab"));
  it("returns to the start on C-g", () => expect(show(run("a|b ab", "C-s ab C-g"))).toBe("a|b ab"));
  it("drops only the failing part on the first C-g", () => {
    const emacs = run("|ab", "C-s abx C-g");
    expect(emacs.searchQuery).toBe("ab");
  });
  it("steps back on DEL", () => expect(show(run("|a ab", "C-s ab DEL"))).toBe("a| ab"));
  it("ends on a command and still runs it", () => expect(show(run("|one two", "C-s two C-a"))).toBe("|one two"));
  it("searches backward from the end", () => expect(show(run("ab ab|", "C-r ab"))).toBe("ab |ab"));
});

describe("macro", () => {
  it("records with C-x ( and plays with C-x e", () => {
    expect(run("|\n\n", "C-x ( - C-n C-x ) C-x e").text).toBe("-\n-\n");
  });
});

describe("scrolling", () => {
  const text = `|${Array.from({ length: 40 }, (_, i) => i).join("\n")}`;
  it("moves by a page minus two lines and takes point along", () => {
    const emacs = run(text, "C-v");
    expect([emacs.top, emacs.lineAt(emacs.point)]).toEqual([8, 8]);
  });
  it("stops at the end", () => expect(run(text, "C-v C-v C-v C-v C-v").echo).toBe("End of buffer"));
});
