# Water: page pictures beside the originals

ORIGINAL left, NEW right. NEW is always the engine's own page (`--page bare`), drawn by a processor (SwiftShader). Code: `cloud/look-water`.

## Pairs

None yet. No water view has finished a picture on this machine, so nothing here claims that one holds beside its original.

## Runs that failed

Machine: 4 cores, 16 GB, nothing else running unless said.

| View | Size | Minutes | Memory of the graphics process | What it was doing |
|---|---|---|---|---|
| spring-pool, untouched `pr/bones-2` (91ff9b6f) | 960x540 | 9 | 7.7 GB, killed by the system | checks ran beside it; my own fault |
| spring-pool | 480x270 | 9 | 8.4 GB, crashed | building `Compose body space` with the clouds in it |
| spring-pool | 240x135 | 7 | 10.4 GB, crashed | the same |
| tidal-flat | 480x270 | 13 | 12.5 GB, killed | building the ground's drawing programs |
| tidal-flat | 480x270 | 12 | 12.1 GB, stopped by hand | `Compose body space` without clouds was done after 211 s and 1.6 GB; then the ground's drawing programs at their first use |
| tidal-flat, painted ground | 480x270 | 25, stopped at my limit | 0.8 GB | every program built after 7 minutes; the picture was asked for with `--settled`, which waits for all rounds of light. Asked for after one ray a pixel since |
| water-column | 480x270 | 3, stopped by hand | 0.1 GB | nothing: its address `10/263/248/270/0>0/0/0/0/24222>C5` finds no galaxy in the catalogue of today, and the page stands at "Choose a galaxy in the catalogue" |

The air, clouds and water in one program, built by themselves in the same browser: 13.4 GB after 220 s and dead. Without clouds: 205 s, 1.5 GB.

## Mended in the code, not yet seen in a picture

| Fault | Before | Now |
|---|---|---|
| The eye looks through water as through glass | bed drawn straight under the ray | the ray bends at each wave and meets the bed where it goes |
| Deep water too dark | divided twice by the index squared, 1.8 times | once, as the original |
| Bubbles under breaking waves | carried over, drawn nowhere | light the water and hide the bed, by the original's sixteen steps |
| Whitecaps | a grey mean between the corners of a tile | break on the crests of the waves drawn, tear and open behind them for six seconds; the cover each wind asks for is kept as the mean |
| Banks and tidal flat | dry | wear a film of water |
| Steam of a spring needed the program of a whole sky | cannot be built here | a program of its own, 15,253 lines unrolled beside 22,251 |

## Views without all they need

- `water-column` has no original and no address that is found.
- `basalt-shore` gives a body and a direction, but no place on it and no height. `column-coast` shows the same rock beside the sea and has its original.
- `river-dusk`, `storm-lake`, `river-bank-*` and `alpine-lake` have no place or address yet.
