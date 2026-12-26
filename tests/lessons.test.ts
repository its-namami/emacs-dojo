import { describe, expect, it } from "vitest";
import { lessons, parsePoint, solutionKeys } from "../src/lessons";
import { Session } from "../src/session";

describe.each(lessons)("lesson $id", (lesson) => {
  it("is solved by its own solution, one step at a time", () => {
    const session = new Session(lesson);
    lesson.steps.forEach((step, index) => {
      const keys = solutionKeys(step.solution);
      keys.forEach((key, position) => {
        expect(session.stepIndex, `before key ${position} (${key})`).toBe(index);
        session.press(key);
      });
      expect(session.stepIndex, JSON.stringify(session.emacs.text)).toBe(index + 1);
    });
    expect(session.done).toBe(true);
  });

  it("does not start solved and fits the window", () => {
    expect(new Session(lesson).stepIndex).toBe(0);
    for (const line of parsePoint([lesson.text, ...Object.values(lesson.files ?? {})].join("\n")).text.split("\n")) expect(line.length).toBeLessThanOrEqual(66);
  });
});

it("lesson ids are unique", () => {
  expect(new Set(lessons.map((lesson) => lesson.id)).size).toBe(lessons.length);
});
