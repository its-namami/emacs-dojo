# Emacs Dojo

**Learn Emacs in your browser: [emacs.its-namami.dev](https://emacs.its-namami.dev)**

[![A lesson in Emacs Dojo](public/social.png)](https://emacs.its-namami.dev)

35 short lessons, played with the real keys. You start with `C-f` and end up working with files, windows and `M-x`. It is free, there is nothing to install and no account, and your progress stays in your browser.

- Every lesson has one small task, and you see right away when it is solved.
- Stuck? `C-c h` gives you a hint.
- It reads your keyboard layout, so it is not only for QWERTY.

## Which browser?

| | |
| --- | --- |
| Mac | Every key is free, because browser shortcuts use Cmd. |
| Windows, Linux | Best in Chrome or Edge. They keep `C-n`, `C-w` and `C-t` for themselves, but one click on "Unlock in full screen" gives them to the dojo. |
| Firefox on Windows, Linux | 23 of the 35 lessons. The other 12 need those three keys, so use the desktop app for them. |

If a key does nothing, press `C-c k`. The keyboard check shows which keys arrive. `C-SPC` is the usual suspect, because many systems use it to switch languages. `C-@` does the same.

## Desktop app

The same dojo, offline and with every key. [Download it](https://github.com/its-namami/emacs-dojo/releases/latest) for Mac, Windows or Linux.

The app is not signed, so the first start needs one extra step. On a Mac, move it to Applications and run `xattr -cr "/Applications/Emacs Dojo.app"`. On Windows, choose "More info", then "Run anyway".

## Contributing

Ideas and bug reports are welcome in the [issues](https://github.com/its-namami/emacs-dojo/issues). Lessons are plain data in [`src/lessons.ts`](src/lessons.ts), and the tests check that each one can be solved.

```sh
npm install
npm run dev
npm test
```

## License

[MIT](LICENSE)
