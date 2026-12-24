# Contributing to Loftboard

There is nothing to install. Open `index.html`, change a file, reload.

Some browsers limit pages opened as files. Any simple local web server works too, for example
`python3 -m http.server --bind 127.0.0.1` in this folder.

## How it fits together
- Scripts load in the order listed in `index.html` and share one object, `LB`.
- The board is a list of items. **Never change an item in place.** Make a new one and call `S.set` or `S.patch`, then `S.commit()` to add an undo step.
- `LB.build(item)` turns an item into paths and text. The screen, PNG and SVG all use it, so draw there and nowhere else.
- To add an item type: a builder in `LB.BUILDERS` (or an outline in `LB.SHAPES`), and a cleaner in `S.cleaners` so files from outside are checked.
- To add an action: push to `LB.lateCommands`. It then appears in search, and in the shortcut list if it has a key.

## Before sending a change
1. Open `tests/index.html`. Every check should pass. Add one for what you changed.
2. Try the change with the mouse, with the keyboard only, and in dark mode.
3. If you add a script, list it in `index.html` **and** `sw.js`, and raise the number in `sw.js`.
4. Only reuse code with a licence that fits MIT, and credit it in `README.md`.

Words in the app are short and plain. Say what happens, and when something goes wrong, say how to fix it.
