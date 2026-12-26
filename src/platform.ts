export const isDesktop = navigator.userAgent.includes("Electron");
export const isMac = /Mac/.test(navigator.platform);

type LockableKeyboard = {
  lock?: () => Promise<void>;
  getLayoutMap?: () => Promise<Iterable<[string, string]>>;
};
export const keyboard = (navigator as Navigator & { keyboard?: LockableKeyboard }).keyboard;

/** Outside macOS, browsers never hand these to a page, but do this instead. */
export const browserKeys: Record<string, string> =
  isDesktop || isMac ? {} : { "C-n": "opens a new window", "C-w": "closes the tab", "C-t": "opens a new tab" };
export const canLockKeys = Boolean(keyboard?.lock);

export const markKeyHelp = isMac
  ? "If C-SPC does nothing, macOS is using it to switch input sources. Press C-@ or C-2 instead, or turn it off in System Settings, Keyboard, Keyboard Shortcuts, Input Sources."
  : "If C-SPC does nothing, your input method is using it to switch languages. Press C-@ or C-2 instead, or change the key in the settings of your input method.";
