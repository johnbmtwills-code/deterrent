# DETERRENT

Two-player missile duel for one iPad, styled on DOMINATION from *Never Say Never Again*. West (the Americas) plays from the top, East (Europe, Africa, Middle East) from the bottom; a vs-computer mode and tutorial show only East's half.

Play: https://johnbmtwills-code.github.io/deterrent/

- Tap a target to fire (costs supply); capture territories by destroying all their targets.
- Hold anywhere for a 2-second airspace shield (charges = territories held).
- Tap an incoming missile inside its green point-cloud cube to intercept.
- You lose when your colour is gone from the map.

`index.html` is self-contained. `src/` holds the sources: `build-map.js` (generates `map.json` from Natural Earth via `world-atlas`), `game.js`, and `assemble.js` (inlines both into `index.html`).
