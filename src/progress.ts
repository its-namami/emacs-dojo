import { lessons } from "./lessons";

const STORAGE_KEY = "emacs-dojo";
type Saved = { current: string; done: string[] };

function load(): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "") as Partial<Saved>;
    return { current: String(saved.current ?? ""), done: Array.isArray(saved.done) ? saved.done : [] };
  } catch {
    return { current: "", done: [] };
  }
}

const saved = load();
const done = new Set(saved.done.filter((id) => lessons.some((lesson) => lesson.id === id)));

function save(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ current: saved.current, done: [...done] }));
  } catch {
    // Storage is blocked. The lessons still work, they are just not remembered.
  }
}

export const progress = {
  get currentIndex(): number {
    return Math.max(0, lessons.findIndex((lesson) => lesson.id === saved.current));
  },
  get count(): number {
    return done.size;
  },
  isDone: (id: string) => done.has(id),
  open(id: string): void {
    saved.current = id;
    save();
  },
  complete(id: string): void {
    done.add(id);
    save();
  },
};
