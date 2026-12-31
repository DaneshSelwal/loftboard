# Using Loftboard

Press `?` in the app for all shortcuts, or `Cmd/Ctrl + K` to search for any action by name.

## Draw
- Pick a tool on the left and drag. A single click places a normal-sized shape.
- Double-click a shape to write in it. Double-click empty space to write anywhere.
- Scroll to move around. Hold `Cmd/Ctrl` and scroll to zoom. `Shift + 1` shows everything.

## Connect
- Draw an arrow (`A`) from one shape to another. It stays attached when you move them.
- Select a shape and click a round button beside it to add the next step, already joined.
- Double-click an arrow to label it. Choose straight, curved or right-angle in the panel.
- Messy flowchart? `Shift + A` tidies it up.

## Go faster
- `X`: type `Login -> Home` lines and get a diagram. Mermaid flowcharts work too.
- `Shift + M`: mind map. `Tab` adds an idea below, `Enter` adds one beside.
- `Shift + P`: templates, and pieces you saved yourself.

## Explain
- Sticky notes (`N`), highlighter (`M`), callouts (`C`), step numbers (`B`), pictures (`I`), tables and code blocks.
- Draw frames (`F`) around parts of the board. Each frame is a slide. **Present** shows them full screen: arrow keys to move, `K` laser, `L` spotlight, `Esc` to stop.

## Keep and share
- Boards save by themselves in this browser. The sign beside the board's name says **Saving**, **Saved** or **Not saved**. Click it to see where the board is kept.
- In that window you can also **choose a file** (Chrome and Edge on a computer). Loftboard then writes every change to it. If the browser asks for permission again after a restart, the sign says **File paused**: click it and allow it.
- `Cmd/Ctrl + B` lists your boards, lets you add **Tags**, and searches board titles, tags, and text inside boards. `Cmd/Ctrl + F` finds text on this board and lets you jump straight to matches in other boards.
- Use **Outline** (`Shift + O`) to filter, jump to, reorder, or lock frames and items, and **Minimap** (`Alt + M`) in the bottom-right corner to pan large boards by dragging.
- Export makes PNG, SVG (Light, Dark, or **Auto** light/dark for READMEs), PDF, a web page, **Copy SVG**, or **Copy Mermaid**, and can export a whole board, a selection, or a single frame.

## Save to GitHub
- Click the branch button in the top left (or open **GitHub** from the menu) to connect a repository.
- Use a fine-grained access token scoped to that one repository, with an expiration date and **Contents: Read and write** permission. By default the token is kept only until the tab closes; avoid remembering it on a shared computer.
- Browse folders in the **Browse** tab and click any `.loft` or `.excalidraw` file to open it. Loftboard remembers which repo file a board belongs to.
- Press `Cmd/Ctrl + Shift + S` (or **Save to GitHub**) to commit both the `.loft` file and its `.svg` picture in one commit. New boards ask for a folder and file name; unchanged boards make no commit.
- The sign beside the board name shows **Saved in this browser**, **Saved to GitHub**, or **Not saved to GitHub yet**. Browser autosave always runs first; optional GitHub autosave in **Settings** is off at first and commits at most once every few minutes after changes.
- If the file changed on GitHub since you opened it, Loftboard stops and offers **Keep both** or **Open theirs** without overwriting or force-pushing.
- Open **History** to inspect earlier commits for the current board and open any old version as a separate copy. **Disconnect** removes your token from the browser.

## Work together
- **Share a link** (when this copy of Loftboard has a relay): press **Share**, make the link and send it. Everybody who opens it is on the board with you, up to 12 people. Choose **Only look** for a link that cannot change anything.
- If the connection drops, keep working. It comes back by itself and your changes are merged. If two people change the same item while apart, the later change wins.
- The board is not stored online. Somebody who has it must be online for a new person to get it.
- **Direct invite** (always there, one person at a time): send an invite, paste the reply you get back. It works on one network and between most home networks. Some strict networks, often at work, at school or on mobile data, will fail. A direct connection that is lost needs a new invite.
