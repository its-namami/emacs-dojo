# Emacs Dojo

Learn Emacs keys by using them. 35 short exercises, from `C-f` to files, windows and `M-x`. Everything runs offline, and progress is stored on your computer.

## Install

Download the file for your system from the releases page.

| System | File |
| --- | --- |
| Mac with Apple chip | `mac-arm64.dmg` |
| Mac with Intel chip | `mac-x64.dmg` |
| Windows | `win-setup.exe`, or `win-portable.exe` to run it without installing |
| Fedora | `.rpm` (`aarch64` for Asahi) |
| Debian, Ubuntu | `.deb` |
| Other Linux | `.AppImage` |

The apps are not signed with a paid certificate, so the first start needs one extra step:

- **Mac:** move the app to Applications, then run `xattr -cr "/Applications/Emacs Dojo.app"` in Terminal.
- **Windows:** choose "More info", then "Run anyway".

There is also a [web version](https://emacs.its-namami.dev). On Windows and Linux, browsers keep `C-n`, `C-w` and `C-t` for themselves, so the 12 lessons that need them are locked there. The desktop app has them all. Chrome and Edge can also unlock them in full screen.

## If a key does nothing

Press `C-c k` for the keyboard check. It shows which keys arrive.

`C-SPC` is the usual suspect: macOS and most input methods use it to switch languages. `C-@` does the same in Emacs. `C-2` works too, but only in the dojo.

## Keys of the dojo itself

| Key | Action |
| --- | --- |
| `RET` | next lesson, once the current one is solved |
| `C-c n`, `C-c p` | next, previous lesson |
| `C-c h` | hint |
| `C-c r` | start over |
| `C-c l` | list of lessons |
| `C-c k` | keyboard check |

## Development

```sh
npm install
npm run dev           # web version
npm run desktop       # desktop app
npm test              # editor, keyboard and lesson tests
npm run test:desktop  # plays all lessons with real key presses
npm run dist          # installers for this system, in release/
```

| File | Purpose |
| --- | --- |
| `src/emacs.ts` | the editor: buffers, windows, files, kill ring, undo, search, macros |
| `src/commands.ts` | the commands, what they do, and their keys |
| `src/keys.ts` | turns keyboard events into names like `M-f`, on any layout |
| `src/lessons.ts` | the lessons, as data |
| `src/session.ts` | checks whether a step is solved |
| `src/main.ts` | the page |
| `desktop/main.cjs` | the desktop window |

To add a lesson, add an object to `src/lessons.ts`. The tests check that its `solution` solves it.

To publish a release, push a tag such as `v2.0.1`.
