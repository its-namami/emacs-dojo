import { Emacs } from "./emacs";
import { parsePoint, solutionKeys, type Goal, type Lesson, type Step } from "./lessons";

const MACRO_COMMANDS = ["end-or-call-kbd-macro", "call-last-kbd-macro"];

const sameNames = (names: string[], buffers: { name: string }[]) =>
  [...names].sort().join() === buffers.map((buffer) => buffer.name).sort().join();

/** One attempt at a lesson: an Emacs plus the progress through its steps. */
export class Session {
  readonly emacs: Emacs;
  stepIndex = 0;
  keyCount = 0;
  /** The goal is reached, but without the commands this step is about. */
  missing: string[] = [];
  private used = new Set<string>();

  constructor(
    readonly lesson: Lesson,
    bindings: Record<string, () => void> = {},
  ) {
    const { text, point } = parsePoint(lesson.text);
    const { file = lesson.id, files, open, killRing } = lesson;
    this.emacs = new Emacs({ text, point: point ?? 0, name: file, files, open, killRing, bindings });
  }

  get step(): Step | undefined {
    return this.lesson.steps[this.stepIndex];
  }

  get done(): boolean {
    return this.stepIndex >= this.lesson.steps.length;
  }

  get par(): number {
    return this.lesson.steps.reduce((sum, step) => sum + solutionKeys(step.solution).length, 0);
  }

  /** Where the cursor has to go, if this step is only about moving. */
  get target(): number | null {
    const goal = this.step?.goal.text;
    if (goal === undefined) return null;
    const { text, point } = parsePoint(goal);
    return text === this.emacs.text ? point : null;
  }

  press(key: string): string | null {
    this.keyCount++;
    const command = this.emacs.press(key);
    if (command) this.used.add(MACRO_COMMANDS.includes(command) ? "*macro" : command);
    this.check();
    return command;
  }

  private check(): void {
    this.missing = [];
    const step = this.step;
    if (!step || !this.reached(step.goal)) return;
    this.missing = (step.uses ?? []).filter((command) => !this.used.has(command));
    if (this.missing.length > 0) return;
    this.stepIndex++;
    this.used.clear();
  }

  private reached(goal: Goal): boolean {
    const { emacs } = this;
    if (emacs.isBusy) return false;
    if (goal.buffer !== undefined && emacs.buffer.name !== goal.buffer) return false;
    if (goal.open && !sameNames(goal.open, emacs.buffers)) return false;
    if (goal.windows && goal.windows.join() !== emacs.windows.map((window) => window.buffer.name).join()) return false;
    if (goal.window !== undefined && emacs.windows.indexOf(emacs.window) !== goal.window) return false;
    if (goal.asked !== undefined && emacs.describedKey !== goal.asked) return false;
    if (goal.text !== undefined) {
      const { text, point } = parsePoint(goal.text);
      if (emacs.text !== text || (point !== null && emacs.point !== point)) return false;
    }
    if (goal.line !== undefined && emacs.lines[emacs.lineAt(emacs.point)] !== goal.line) return false;
    if (goal.region !== undefined) {
      const region = emacs.region;
      if (!region || emacs.text.slice(region.from, region.to) !== goal.region) return false;
    }
    return !goal.saved || emacs.savedText === emacs.text;
  }
}
