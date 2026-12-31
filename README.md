# Loftboard

A whiteboard for detailed diagrams and clear explanations. Draw boxes, arrows, flowcharts and
freehand sketches. Your boards stay on your own computer.

**Use it now: [daneshselwal.github.io/loftboard](https://daneshselwal.github.io/loftboard/)**

## Try it

Open the link above, or download this project and double-click `index.html`. There is nothing to
install, and no account. After the first visit the link also works offline.

- [How to use it](docs/GUIDE.md)
- [Roadmap and what is done](PLAN.md)
- [How to help build it](CONTRIBUTING.md)

## What it does

- Hand-drawn or crisp shapes, arrows that stay attached, labels, groups, guides, dark mode
- Text to diagram, Mermaid flowcharts, automatic layout, mind maps, templates, icons
- Sticky notes, callouts, tables, code, pictures, frames as slides with full-screen presenting
- Saves by itself, with a sign that shows it, and can keep a file on your computer up to date
- Many boards, earlier versions, offline use, PNG, SVG, PDF and web page export, `.excalidraw` import
- Open boards from your own GitHub repo (`.loft` and `.excalidraw`) and save `.loft` + `.svg` back in one commit
- Live editing and comments: direct invites with no server of ours, or one encrypted link through a small
  relay you can run yourself for free ([how](relay/README.md))

## What leaves your computer

- **Working alone:** nothing. Boards stay in your browser.
- **GitHub (when you connect a repo):** requests go only to `https://api.github.com` with your fine-grained token in the `Authorization` header. By default the token stays only until the tab closes; if you choose **Remember on this computer**, note that other pages on `daneshselwal.github.io` share the same browser storage.
- **Direct invite:** the board goes straight to the other person, encrypted. To find each other, both browsers
  ask a public STUN server (Cloudflare or Google), which sees your IP address and never the board.
- **Share a link** (only when a relay is set up): everything is encrypted in the browser. The key is only in the
  part of the link after `#`, which browsers do not send. The relay stores no board and cannot read one.
  Its host, Cloudflare, sees IP addresses and the time and size of messages.

## Licence and credits

MIT, see [LICENSE](LICENSE). All code and icons were written for this project.
No third-party code is included in the app. The tests use Playwright, and the relay is published with Wrangler;
both are only downloaded where the tests or the relay are run.
