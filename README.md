# Chess

Tired of losing to your friend on Chess.com and looking for a way to level the playing field? Sit down at this board instead. A chess engine reads the position, explains what just happened, and points at a sensible next move. Place a bet on yourself if you are feeling brave. The engine stays on this site. It does not play your games on Chess.com or Lichess.

Play it here: [huzi9951.github.io/chess-coach](https://huzi9951.github.io/chess-coach/)

The first visit downloads the engine, about 95 MB, and the browser keeps it after that.

## What you can do

- Play the computer as White or Black, or pass the same screen back and forth with a friend.
- Invite someone with a link. You keep the coach. They get a plain board, the clock, and the moves. Nothing about the evaluation goes over the connection.
- If a second person opens that link, the first one is out immediately. Only the newest guest can play.
- Pick a clock or leave it off: no clock, 2 minutes, 5 minutes, 10 minutes, or a custom time from 1 to 180 minutes. A player's clock does not start until that player has made a move.
- Step through earlier positions with the arrows. Looking back does not change the live game, the clock, or the friend connection.
- Your own pieces sit at the bottom when you choose a color.
- Undo exists only against the computer. A game against a person has no take-backs.
- A quiet move shows a dot. A capture shows a ring around the piece, so the mark does not disappear underneath it.
- Every move plays a short tone. A capture plays a lower one.
- Against a friend, checkmate or a flag stops the clock. Confetti falls, the picture sits in the middle, and the song loops until you close it. Against the computer, a win shows a quieter card. A draw stays quiet.

## The coach

The coach is [Stockfish 19](https://stockfishchess.org/) with the full network, running in the browser on one thread. GitHub Pages cannot send the headers the multi-thread build needs, so this build is the full net on a single thread. Same network, one core.

While it is your turn, the coach shows:

- a written note about the last move and the reply it likes
- arrows for that idea
- an evaluation bar from White's point of view

The computer has three speeds. Casual misses a lot. Club is steady. Strong searches deeper, close to full strength. Against the computer, the engine also plays its own moves. Against a person, it only advises the player who sent the invite.

The coach can be turned off. The written advice is tied to the engine's line, so it does not invent a move the search did not play.

## A game with a friend

You send a link. The connection is WebRTC, with PeerJS used to find each other. Your browser is in charge of the position and the clock. The other browser sends moves and receives the position back.

The link carries the board, the move list, whose color you chose, and the clock. It does not carry the evaluation, the arrows, or the written advice. If you close the page, the link dies. If you invite again, the old guest is told to stop and the new link is a new game.

## Run it yourself

```bash
npm install
npm run dev
```

Open the address Vite prints. `npm run build` writes a static site to `dist/`. There is no server and no API key. The engine files are copied into `public/engine` when you install, start, or build.

## How this copy is hosted

The live site is GitHub Pages for this repository, served from the `gh-pages` branch. The source lives on `main`. The published folder is the Vite build plus the Stockfish files.

The project is GPL-3.0-or-later because it ships Stockfish, which is GPL.
