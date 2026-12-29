# shared

The maths, chance and noise that the makers in Rust have in common. A maker takes it by path (`shared = { path = "…/core/shared" }`) and names the parts as its files always called them: `pub use shared::{stone_noise as noise, v32 as m};`.

| Part | What | Who |
|---|---|---|
| `v32` | vectors, 3 x 4 matrices, a random stream, single precision | valley, crags, the sea's coast |
| `v32_noise` | the same with value noise and its octaves | ground, rivers, the cast's bodies, islands, rock world |
| `exact` | exp, ln, sin from + - * / alone, and work shared among threads | weather, climate, geology, faults |
| `planet_noise` | gradient noise in doubles, variance 0.45, cells, billows | weather, climate, geology, faults |
| `stone_noise` | gradient noise in singles about -1..1, facets, crests, cells in the plane | valley, crags, coast, islands |
| `grid`, `bvh`, `rock`, `contact`, `tint` | a planet's grid; rays through boxes; rock walls, their feet and their colours | climate and geology; bodies, reptiles, rock world; valley and crags |

`planet_noise` and `stone_noise` stir a cell's number alike and then differ in the slopes they give it: neither can stand in for the other. The noise of water is in `sea-maker/core/water`, with factors of its own. Land and life were accepted by eye on these numbers: change none of them; add beside.
