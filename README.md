# Undershine

Crystal against jelly, by the light of an underground lake. A strategy game for one or two, in the browser, on a phone or a computer, online or off.

![Undershine](web/icons/share.jpg)

## Playing

- **Step** one cell: your piece stays and a new one grows beside it.
- **Leap** two cells: the whole piece moves.
- Every enemy touching the cell you land on joins your side.
- If a side can't move, the other takes every empty cell. Whoever holds more of the lake wins.

Tap a piece and then a cell, or drag it there. Tapping an empty cell next to one of your pieces grows into it. Drag anywhere else to turn the board; pinch or scroll to zoom. On a keyboard: arrows, Enter, `U` to take back, `H` for a hint.

*Even match* adjusts to how you play. Otherwise there are five levels, from *Very easy* to *Expert*, and two players on one screen. There are five boards and a new one every day.

Three **themes**, picked on the front screen: *Lake*, an underground lake at sunset; *Synthwave*, a neon city on an endless grid; and *Inkfold*, a pop-up book in daylight. Each has its own scenery, soundtrack and pieces: crystal against jelly on the lake, folded paper cranes against living ink in the book, and hovering neon diamonds against liquid chrome in the city.

## How it's made

No libraries, no image or sound files: everything you see and hear is computed as you play.

| | |
|---|---|
| `src/` | Rules and AI in Rust, compiled to 45 KB of WebAssembly: bitboards, iterative-deepening alpha-beta with a transposition table |
| `web/js/render.js`, `shaders.js` | A WebGL 2 renderer: ray-traced refraction inside each crystal, ray-marched jelly that fuses with its neighbours, reflections, bloom and depth of field |
| `web/js/stage.js` | Everything that moves: jelly springs, the columns, 16 kinds of takeover, the camera, the finale |
| `web/js/themes.js` | The colours of each theme; its scenery is in the shaders (`NEON`) and its band in the score |
| `web/js/audio.js` | The score and sound effects, synthesised live; the music follows the game and the effects stay in its key |
| `web/js/game.js`, `main.js` | Boards, turns, input, coaching, results and replay |

## Working on it

```powershell
python serve.py     # http://localhost:8150
.\build.ps1         # run the tests and rebuild web/undershine.wasm (needs Rust and its wasm32-unknown-unknown target)
```

Fonts: Unbounded and Outfit, under the SIL Open Font License.
