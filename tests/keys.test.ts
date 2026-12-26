import { describe, expect, it } from "vitest";
import { KeyReader, type KeyInput } from "../src/keys";

function event(key: string, code: string, mods = ""): KeyInput {
  return {
    key,
    code,
    ctrlKey: mods.includes("C"),
    altKey: mods.includes("A"),
    shiftKey: mods.includes("S"),
    metaKey: mods.includes("W"),
    getModifierState: (name) => name === "AltGraph" && mods.includes("G"),
  };
}

// On Colemak-DH the key that is E on QWERTY types f, and F types t.
const colemak = { getLayoutMap: async () => [["KeyE", "f"], ["KeyF", "t"], ["KeyI", "u"], ["Comma", ","]] as [string, string][] };

describe("Mac", () => {
  it("reads Option keys through the active layout", async () => {
    const reader = new KeyReader(true);
    await reader.refresh(colemak);
    expect(reader.read(event("ƒ", "KeyE", "A"))).toBe("M-f");
    expect(reader.read(event("†", "KeyF", "A"))).toBe("M-t");
    expect(reader.read(event("Dead", "KeyI", "A"))).toBe("M-u");
    expect(reader.read(event("¯", "Comma", "AS"))).toBe("M-<");
  });
  it("falls back to the typed symbol, then to QWERTY", () => {
    const reader = new KeyReader(true);
    expect(reader.read(event("ƒ", "KeyE", "A"))).toBe("M-f");
    expect(reader.read(event("Dead", "KeyU", "A"))).toBe("M-u");
  });
  it("learns the layout from typing", () => {
    const reader = new KeyReader(true);
    reader.read(event("u", "KeyI"));
    expect(reader.read(event("Dead", "KeyI", "A"))).toBe("M-u");
  });
  it("leaves Command shortcuts alone", () => expect(new KeyReader(true).read(event("q", "KeyQ", "W"))).toBeNull());
});

describe("Windows and Linux", () => {
  const reader = new KeyReader(false);
  it("uses the letter, not the position", () => {
    expect(reader.read(event("f", "KeyE", "C"))).toBe("C-f");
    expect(reader.read(event("f", "KeyE", "A"))).toBe("M-f");
    expect(reader.read(event("<", "Comma", "AS"))).toBe("M-<");
  });
  it("types AltGr characters", () => expect(reader.read(event("@", "KeyQ", "CAG"))).toBe("@"));
  it("supports non-Latin layouts", () => expect(reader.read(event("а", "KeyF", "C"))).toBe("C-f"));
});

it("names special keys", () => {
  const reader = new KeyReader(false);
  expect(reader.read(event(" ", "Space", "C"))).toBe("C-SPC");
  expect(reader.read(event(" ", "", "C"))).toBe("C-SPC");
  expect(reader.read(event("@", "Digit2", "CS"))).toBe("C-@");
  expect(reader.read(event("Backspace", "Backspace", "A"))).toBe("M-DEL");
  expect(reader.read(event("F4", "F4", "A"))).toBeNull();
  expect(reader.read(event("Shift", "ShiftLeft", "S"))).toBeNull();
});
