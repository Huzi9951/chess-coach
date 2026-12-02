# Side Line

A chess table you can play in the browser. Drag a piece, and the coach explains the last move, shows an evaluation bar, and draws the suggested reply. Stockfish runs on the device, so the site is a static folder and can be hosted for free.

## Play locally

```bash
npm install
npm run dev
```

Open the URL Vite prints.

## Host it for free

The production build is plain files in `dist/`. No server and no API key.

**Cloudflare Pages.** Create a project, set the build command to `npm run build`, and set the output directory to `dist`. The free plan is enough.

**GitHub Pages.** Push this repo to GitHub, then in Settings → Pages choose GitHub Actions. The workflow in `.github/workflows/pages.yml` publishes `dist/` on every push to `main`.

Relative asset paths are already set, so either host can serve the site from a subpath.

## What’s in this version

- Play White, play Black, or pass-and-play on one device
- Casual, club, and strong computer
- Coach text grounded in the engine line, plus arrows and an evaluation bar
- Undo, flip, and copy PGN

Screen reading and autonomous play on other chess sites are later steps. The computer already plays its side on this board.
