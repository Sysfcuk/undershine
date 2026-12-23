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

Six **themes**, picked on the front screen, each with its own scenery, soundtrack and pieces:

- *Lake*: crystal against jelly, on an underground lake at sunset.
- *Synthwave*: hovering neon diamonds against liquid chrome, in a neon city on an endless grid.
- *Inkfold*: folded paper cranes against living ink, in a pop-up book in daylight.
- *Ringfall*: suns against voids, on rings of ice around a black hole.
- *Everwild*: blossom trees against snowflakes, on a little planet with no edges.
- *Glimmerwood*: neon flowers against wire reindeer, in a wood strung with lights.

**Ringfall** changes the rules too. Its board is a set of rings, and tiles that share an edge are neighbours. After every third move each ring turns one place and carries its pieces along. On some boards the black hole then swallows the innermost ring, with everything on it. It has five boards of its own and a daily one.

**Everwild** has no edge to its board: go off one side and you come back on the other. Drag to roll the planet; turn it with the right button or a two-finger twist. An empty tile with one side's pieces all round it fills in by itself. Lakes freeze where winter holds the shore, and the day wears on as the planet fills. It has four boards of its own and a daily one.

**Glimmerwood**'s boards are strung with lights, wired in series. Land on a string and the current runs from there both ways, turning every enemy on it until it comes to a gap; where strings cross, it runs along them all. Leaping off a string leaves a gap in it. The great tree behind the board keeps the score: each of its ropes of light belongs to whoever is winning it. It has five boards of its own and a daily one.

## How it's made

No libraries, no image or sound files: everything you see and hear is computed as you play.

| | |
|---|---|
| `src/` | Rules and AI in Rust, compiled to 50 KB of WebAssembly: bitboards, iterative-deepening alpha-beta with a transposition table. On turning boards it searches through the turnings to come |
| `web/js/render.js`, `shaders.js` | A WebGL 2 renderer: ray-traced refraction inside each crystal, ray-marched jelly that fuses with its neighbours, reflections, bloom and depth of field |
| `web/js/ringfall.js` | The black hole: for each pixel near it, light is traced backwards through curved space. Also the suns, the voids, the ice and the dust |
| `web/js/everwild.js` | The planet: an endless flat board wrapped round a ball, with its grass, blossom, snow, lakes, clouds and hours of the day |
| `web/js/stage.js` | Everything that moves: jelly springs, the columns, the takeovers, turning and falling rings, the camera, the finale |
| `web/js/themes.js` | The colours of each theme; its scenery is in the shaders (`NEON`) and its band in the score |
| `web/js/glimmer.js` | The wood: trees grown and then strung with rope lights, the field of lights, neon flowers, reindeer and black water |
| `web/js/audio.js` | The score and sound effects, synthesised live; the music follows the game and the effects stay in its key. In Ringfall the board plays itself: each ring is a loop, and the pieces on it are the notes. Everwild sings a round that never ends. Glimmerwood is a row of handbell ringers, one to each note, standing across the clearing |
| `web/js/game.js`, `main.js` | Boards, turns, input, coaching, results and replay |

## Working on it

```powershell
python serve.py     # http://localhost:8150
.\build.ps1         # run the tests and rebuild web/undershine.wasm (needs Rust and its wasm32-unknown-unknown target)
```

Fonts: Unbounded and Outfit, under the SIL Open Font License.
