// Turns browser keyboard events into Emacs key names such as "C-f", "M-<" or "RET".

export type KeyInput = Pick<
  KeyboardEvent,
  "key" | "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey" | "getModifierState"
>;

const NAMED: Record<string, string> = {
  Enter: "RET",
  Escape: "ESC",
  Backspace: "DEL",
  Tab: "TAB",
  Delete: "<delete>",
  ArrowLeft: "<left>",
  ArrowRight: "<right>",
  ArrowUp: "<up>",
  ArrowDown: "<down>",
  Home: "<home>",
  End: "<end>",
  PageUp: "<prior>",
  PageDown: "<next>",
};

const MODIFIERS = new Set(["Control", "Alt", "Shift", "Meta", "AltGraph", "CapsLock", "Fn", "NumLock", "OS"]);

const SHIFTED: Record<string, string> = {
  ",": "<", ".": ">", "<": ">", "/": "?", "-": "_", "2": "@", "5": "%", "9": "(", "0": ")", ";": ":", "'": '"',
};

// What Option+letter types on a Mac, for browsers that cannot tell us the keyboard layout.
const MAC_OPTION: Record<string, string> = {
  "ƒ": "f", "∫": "b", "√": "v", "∂": "d", "¬": "l", "ç": "c", "∑": "w", "≤": ",", "≥": ".", "¯": ",", "˘": ".",
};

const isAscii = (key: string) => key.length === 1 && key >= "!" && key <= "~";

function usKey(code: string): string | undefined {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
  if (/^Digit\d$/.test(code)) return code.slice(5);
  return { Comma: ",", Period: ".", Slash: "/", Minus: "-", Semicolon: ";", Quote: "'" }[code];
}

type LayoutKeyboard = { getLayoutMap?: () => Promise<Iterable<[string, string]>> };

export class KeyReader {
  /** Physical key -> character, as reported by the browser. */
  private layout = new Map<string, string>();
  /** The same, learned from what the user types. Wins over `layout`. */
  private learned = new Map<string, string>();

  constructor(private readonly mac: boolean) {}

  /** Ask the browser for the active layout. Call again when the window regains focus. */
  async refresh(keyboard?: LayoutKeyboard): Promise<void> {
    this.learned.clear();
    try {
      const map = await keyboard?.getLayoutMap?.();
      if (map) this.layout = new Map(map);
    } catch {
      // Not available here. Learned keys and the US layout still work.
    }
  }

  /** Returns the Emacs name, or null when the event should be left to the system. */
  read(event: KeyInput): string | null {
    if (MODIFIERS.has(event.key) || event.metaKey) return null;

    // Windows reports AltGr as Ctrl+Alt. It types characters and is never a command.
    const altGr = !this.mac && event.getModifierState("AltGraph");
    const ctrl = event.ctrlKey && !altGr;
    const alt = event.altKey && !altGr;
    const prefix = (ctrl ? "C-" : "") + (alt ? "M-" : "");

    // Remappers and remote desktops may leave `code` empty. Option+Space types "\u00a0".
    if (event.code === "Space" || event.key === " " || event.key === "\u00a0") return `${prefix}SPC`;
    if (/^F\d+$/.test(event.key)) return prefix ? null : `<${event.key.toLowerCase()}>`;
    const named = NAMED[event.key];
    if (named) return prefix + named;

    if (!ctrl && !alt) return this.readPlain(event);

    // On a Mac, Option changes the character (Option+f types ƒ, Option+u starts an
    // umlaut), so only the physical key and the layout say which letter was meant.
    let char = isAscii(event.key) && !(alt && this.mac) ? event.key : this.fromLayout(event);
    if (!char) return null;
    if (ctrl && event.shiftKey && (char === "2" || char === "-")) char = SHIFTED[char];
    return prefix + char.toLowerCase();
  }

  private readPlain(event: KeyInput): string | null {
    if (isAscii(event.key)) {
      if (!event.shiftKey && !event.getModifierState("CapsLock")) this.learned.set(event.code, event.key);
      return event.key;
    }
    // Longer names are dead keys, media keys and the like.
    return event.key.length === 1 ? event.key : null;
  }

  private fromLayout(event: KeyInput): string | undefined {
    const known = [this.learned.get(event.code), this.layout.get(event.code), MAC_OPTION[event.key]];
    const char = known.find((candidate) => candidate && isAscii(candidate)) ?? usKey(event.code);
    return char && event.shiftKey ? SHIFTED[char] ?? char : char;
  }
}
