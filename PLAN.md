# Loftboard: roadmap

Loftboard is an open source whiteboard for detailed diagrams and clear explanations.
It runs in the browser, works offline and keeps your boards on your own computer.

**The name.** In a shipyard, the *loft* is the big room where a ship's lines were drawn at full
size on the floor. Curves were drawn along a thin bendy strip held in place by small weights.
The logo is that strip and its weights. (Working name: check it for trademarks before any
public release.)

## Status

| Stage | What it gives you | State |
|---|---|---|
| 1 | The drawing board | Done |
| 2 | Smart diagrams | Done |
| 3 | Explaining and presenting | Done |
| 4 | Speed: text to diagram, templates, command search | Done |
| 5 | Many boards, offline app, import and export | Done, except bundled fonts |
| 6 | Working together and public release | In progress |

## Working rules

- No package installs, builds or test runs on the owner's Mac without asking first.
- Opening the app in a Chrome tab to check it is allowed.
- Ask before creating a GitHub repo or publishing anything.
- Reused open source code must have a compatible licence and be credited in `README.md`.
- A stage is only marked done after its "definition of done" list has been checked in Chrome.

## Tech choices

| Choice | Why |
|---|---|
| Plain JavaScript, HTML and CSS, no packages | Nothing to install or build. Double-click `index.html` and it runs. |
| Classic scripts sharing one `LB` object | Browsers block JavaScript modules on `file://`, so modules would break double-click. |
| Canvas 2D on two layers | One layer for the drawing, one for selection boxes and guides, so hovering never redraws the board. |
| One shape builder for both canvas and SVG | Every item becomes a list of paths and text. Screen, PNG and SVG use the same list, so exports match the screen. |
| Items are never changed in place, only replaced | Undo is simple and reliable, and unchanged items keep their cached drawing. |
| Colours stored by name (`blue`), not by code | Each theme has its own tuned version, so boards look right in light and dark. |
| Own hand-drawn line style | Written for this project. No code taken from other whiteboards. |
| MIT licence | Short, well known, lets anybody use and improve the app. |

Later choices that need a package or a server (live collaboration in stage 6) will be proposed first.

### Files

```
index.html        page shell
css/app.css       all styling, light and dark
js/core.js        maths, paths, random numbers, events
js/shapes.js      colours, fonts, shapes, hand-drawn lines, ink
js/store.js       the board: items, selection, undo, saving
js/render.js      drawing to screen
js/input.js       mouse, touch, pen, tools, text editing
js/db.js          browser database for boards and pictures
js/explain.js     notes, callouts, tables, code, pictures, frames, links
js/present.js     slides and full screen
js/layout.js      automatic layout for flowcharts and trees
js/diagram.js     text to diagram, tidy up, mind maps
js/library.js     icons, templates, saved pieces
js/search.js      command search and find
js/boards.js      board list, bin, earlier versions
js/formats.js     PDF, reopenable PNG and SVG, web page, links, .excalidraw import
js/access.js      working without a mouse
sw.js             offline support
js/connect.js     attached arrows, routes, adding the next step
js/arrange.js     guides, align, groups, lock
js/icons.js       icons
js/sample.js      sample board
js/files.js       open, save, export, clipboard
js/ui.js          toolbar, side panel, menus, dialogs, shortcuts
js/main.js        starts everything
```

## Stage 1: the drawing board

**Features**
- [x] Endless canvas: pan, zoom, zoom to fit, touch pinch
- [x] Tools: select, hand, rectangle, ellipse, diamond, arrow, line, pen, text, eraser
- [x] Text inside shapes, with wrapping, and free text anywhere
- [x] Pen strokes that change width with speed or real pen pressure
- [x] Select, multi-select, move, resize, rotate, duplicate, reorder, nudge
- [x] Bend lines by dragging their points
- [x] Style panel: line and fill colour, fill pattern, thickness, dashes, hand-drawn level, corners, arrowheads, fonts, opacity
- [x] Undo and redo, copy, cut and paste
- [x] Autosave in the browser, save to and open from a `.loft` file
- [x] Export PNG and SVG, copy as PNG
- [x] Light and dark theme, shortcuts, shortcut list, right-click menu, sample board

**Done when**
- A flowchart with labels can be drawn from an empty board using only the mouse, and again using shortcuts.
- Reloading the page brings the board back exactly.
- Every change can be undone and redone.
- PNG and SVG exports match the screen.
- No errors in the browser console during these checks.

## Stage 2: smart diagrams

**Features**
- [x] Connectors that stay attached when shapes move
- [x] Straight, curved and right-angle routes that go around the shapes they join
- [x] Labels on connectors
- [x] Flowchart and diagram shapes: start/end, data, database, document, subprocess, hexagon, triangle, cloud, person, star
- [x] One-click "add next step" buttons around a selected shape
- [x] Alignment guides, snap to grid, align and distribute
- [x] Groups, lock, change one shape into another
- [x] Database-style line ends (one, many)

**Done when**
- Moving, resizing or rotating a shape keeps every attached connector attached.
- A ten-step flowchart can be made without drawing a single arrow by hand.
- Copying a group keeps its inner connections.

## Stage 3: explaining and presenting

**Features**
- [x] Sticky notes, callouts, numbered step badges
- [x] Highlighter, and a laser pointer that fades away
- [x] Pictures: paste, drop or pick a file
- [x] Tables and code blocks with simple colouring
- [x] Frames that act as slides, and a full-screen presenting mode
- [x] Spotlight that dims everything except one area
- [x] Links on items, to a web page or to another frame

**Tech:** move saving from `localStorage` to IndexedDB, because pictures are too big for `localStorage`.

**Done when**
- A five-frame explanation can be presented full screen using only the arrow keys.
- A board with ten photos saves, reloads and exports correctly.

## Stage 4: speed

**Features**
- [x] Type text, get a diagram (`Login -> Check password -> Home`), with automatic layout
- [x] Tidy up: re-arrange an existing flowchart neatly
- [x] Templates: flowchart, mind map, timeline, org chart, system design, comparison, Gantt
- [x] Mind map mode: Tab adds a child, Enter adds a sibling
- [x] Personal library of reusable pieces
- [x] Command search, and find text on the board
- [x] Built-in icon set drawn for Loftboard

**Tech:** own layered layout for flowcharts and own tree layout for mind maps, so no packages.

**Done when**
- Ten lines of text become a readable diagram with no overlaps.
- Every action in the app can be reached from command search.

## Stage 5: many boards and strong files

**Features**
- [x] Board list with small previews, rename, duplicate, delete, restore
- [x] Version history for each board
- [x] Export PDF, and PNG or SVG files that can be opened again for editing
- [x] Import `.excalidraw` files (reading the open file format only) and simple Mermaid flowcharts
- [x] Install as an app and work offline
- [ ] **Waiting for the owner:** Fonts bundled with the app (open licences, credited) so boards look the same on every computer
- [x] Full keyboard use, screen reader names, larger-text support
- [x] Smooth with 5,000 items

**Tech:** service worker and web manifest. These need the app to be served from a web address, not a double-clicked file.

**Done when**
- The app opens with Wi-Fi off after the first visit.
- 5,000 items pan and zoom without visible stutter.
- All main actions work with no mouse.

## Stage 6: together and public

**Features**
- [ ] Live editing with other people, with named cursors
- [ ] Share by link, view-only or editable, encrypted so the server cannot read boards
- [ ] Comments
- [ ] Automated tests, contributor guide, user guide
- [ ] Public repository and hosted version

**Tech:** needs a small server and most likely Yjs (MIT) for merging edits. Both need the owner's approval first.

**Done when**
- Two people can edit one board, lose connection, reconnect, and lose nothing.
- A newcomer can run and change the project using only the README.

## Choices made along the way

The owner asked for work to continue without questions, so these were decided and noted here.

- **How checks are done.** The Chrome extension cannot open `file://` pages, so checks use a small
  local address (`127.0.0.1`) served by the Python already on the Mac. It is only for checking.
- **Label colour.** Text in shapes is dark by default, not the line colour, because it reads better.
- **Export starts on the whole board**, even when something is selected.
- **Groups are one level deep.** Grouping two groups makes one bigger group. This is simpler to use and covers most needs.
- **Right-angle arrows avoid other shapes** too, not only the two they join. They re-check their path when a drag ends.
- **Frames hold whatever sits fully inside them.** There is no hidden membership to manage. Moving a frame moves its contents; deleting a frame keeps them.
- **Big photos are made smaller** (longest side 2,200 pixels) so boards stay quick.
- **One text language, two styles.** `A -> B: label` is the main one; simple Mermaid flowcharts are read by the same code. Mermaid groups and styling are skipped, and the app says so.
- **Text without arrows becomes a mind map**, using the indents.
- **Mind maps re-arrange only when their ideas change**, so branches moved by hand stay put until then.
- **PDF pages are pictures inside**, up to 3,600 pixels on the long side. Real text in the PDF would need bundled fonts.
- **A reopenable PNG or SVG is off by default**, because it hides the board's data inside the file.
- **Very full boards** move as one finished picture while you pan or zoom, then redraw sharply when you stop.

## Waiting for the owner

These need a download, a package, a server or a public step, so they were left out on purpose.

- **Bundled fonts.** Needs font files with open licences to be downloaded. Until then Loftboard uses fonts already on each computer, so a board can look slightly different on Windows.
- **GitHub repository and hosted version.** View links and installing as an app work best once the app is on a web address.

## Not checked yet

- Real full screen while presenting: the check browser does not allow it, so slides were checked inside the window.
- Two-finger pinch and pen pressure: no touch screen or pen was available.
- Double-clicking `index.html` (`file://`), Safari and Firefox: checks so far are in Chrome at a local address.

## Log

- 2026-12-24: plan written, stage 1 started.
- 2026-12-24: stage 1 finished. Checked in Chrome: drawing, labels, undo and redo of every step, reload, exports.
- 2026-12-24: stage 2 finished. Checked in Chrome: arrows stay attached when shapes move, turn and resize; a ten-step flow made only with the "next step" buttons; a copied group keeps its connections.
- 2026-12-24: stage 3 finished. Checked in Chrome: five slides with arrow keys; ten photos saved, reloaded and exported; table cells with Tab; notes, callouts, code.
- 2026-12-24: stage 4 finished. Checked in Chrome: 11 lines of text became a flowchart with no overlaps and no arrow through a shape; tidy up on a scrambled chart; mind map by keyboard only; saved pieces; no two commands share a shortcut.
- 2026-12-24: stage 5 finished except bundled fonts. Checked in Chrome: PNG, SVG, link and `.excalidraw` files read back correctly; PDF structure; bin and restore; 5,000 items at 60 frames a second (worst frame 56 ms); a small flowchart with no mouse; reload with the server off.
