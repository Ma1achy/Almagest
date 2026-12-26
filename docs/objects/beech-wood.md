# The old beech wood, in the engine

Scene B of `cloud/photo-real` (`photoreal/tools/objects/photo-real/src/wood.rs`, `plant.rs`; picture `photo-real-images/final/wood-3024.png`): an old beech and oak wood in early autumn with a fallen log, moss, ferns and one leaf after another on the ground. Its code runs as wasm in the same file as the valley's (`src/makers/ground/valley`); the place is `land.place: { maker: 'beech wood' }`, the kind `beech-wood`.

| Part | Whose |
|---|---|
| `wood.rs` | the old lines, cut into parts that can be asked for one by one: where each tree, sapling, spray, tuft, leaf, twig and frond is, its colour, the log's skin, the ground |
| `plant.rs` | the old file; `every`, `rows` and `Limb` leave parts out for a look from afar |
| `things.rs` | ours: the list of things, bunches of sprays, and the simpler forms: a leaf of four corners, one blade for a spray, then fewer and wider ones with the same area |
| `kinds/beech-wood` | ours: puts them on the ground, chooses levels, shades them |

`tests/unit/kinds/beech-wood.test.ts` holds it to what the old maker counts at its own camera: 455 trees, 434 saplings, 297,797 sprays, 13,502 tufts, 485,870 leaves, 3,143 fronds.

What differs from the old picture, known without having seen one:

- Light: the engine's sun, sky and shadow; no light thrown from leaf to leaf. How much sky is open under the crowns is one law of height (a tenth at the ground, for 5.8 m² of leaf over a square metre). The ground's pages do not know it: bare ground between the leaves gets the whole sky.
- The nearest trunk has faces 8.4 mm wide where the old one had 3.5 mm, and the log 2.2 mm for 1.4 mm.
- Litter, ferns and twigs lie only in the wedge that the old camera saw, as its maker has it.
- No blur of near and far.
