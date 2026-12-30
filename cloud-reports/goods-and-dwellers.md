# Goods, dwellers and other ways up

## What works, and how to ask

- Ways up: `src/makers/built/settlements/development/`. Abilities are records: what each opens, the hands needed to keep it, and its ways (abilities before it, conditions of the world). `development.ts` takes its eleven steps from this web and keeps their dates and power. Metal under water: cold, at a vent, by current, by living things. Launch: by burning fuel, nuclear, from the sea surface, through ice, or never. A people with too few heads loses an ability and what hangs on it (`able`, `lost`).
- Goods: `src/makers/built/goods/`. A good names its stuff, form, unit mass, keeping, air, carriage and held energy. One form of making runs from hunting to chips and smelting in orbit. Each closes in mass and makes no energy (tested).
- Economy: `src/engine/simulate/goods/`. Towns, works with hands, tools, power and water, stocks, prices in hours of work, trade less the road, spoiling on the way. Verb: `goods summary|town NUMBER|trade|why --address WORLD [--at SECONDS]`.
- Dwellers: `src/engine/simulate/dwellers/`. Age, home, kin, work from the works of their town, dress, tools, a day by the clock, a body from the one body maker. Crowd counts sum to the town. Verb: `dwellers one|body|crowd TOWN [NUMBER] --address WORLD`.
- Faces: `goods`, `dwellers`. Both need peoples switched on.
- Proof: `PROOF=1 npx vitest run tests/unit/engine/simulate/goods` prints one people on land and one under water at three dates each.

## What the proof says

| | land 800 y | land 9800 y | land 10400 y | water 800 y | water 9800 y and 10400 y |
|---|---|---|---|---|---|
| makes | wood, grain, flour, bread, greens, meat, hides, clay | and ore, iron, pots | and more of the same | fish, dried fish, salt, shell vessels | and sea cloth, native copper, copper tools |
| lacks | metal, circuits | circuits | circuits | cloth, metal, circuits | circuits |
| not next because | metal not before 2844 y | current not before 9860 y | coal spent; stars not before 10987 y | farming not before 1200 y | no fire; current not before 23332 y |
| trades | bread | bread | bread | vessels | copper tools |

At midnight the watch and the night bakers, furnace shift or fishers are at work; the rest sleep.

## What is left

- No real world address answers yet: `peoples` returns "dated tool-using lineages in the life web" for native peoples. The verbs were checked up to that answer. The proof builds its peoples directly.
- Dwellers do not use streets, doors, vehicles or the `ways` face. Places are seeded points around the town and the road is a straight line.
- Crowds are counts by role and activity. Marks, simple bodies and full poses are not drawn or posed.
- Only food, cloth, vessels, tools, fire and devices are wanted, so most grown people are "home". Building, care, medicine and schooling ask no work yet.
- Without real sites a town is one of 24 shares of the world's people, so a "town" can hold millions.
- Trade loads are solved for one day; stocks are a level, not a history.
- `networks/food-trade.ts` is unchanged: food is still traded there over the town nets, and again by `goods`. They should become one.
- The `goods` and `dwellers` verbs have no effect test in `tools/cli/inspect`, so `every-verb.test.mjs` (already failing) now misses two more.
- The whole unit suite was stopped after 45 minutes: many tests fail here without a graphics card. Settlement, goods, network, verb-table, search, dead and layout tests were run against the base.
- Cloth, tools and device rations and batch hours are chosen figures, marked in their source lines.

## Choices made

- Metal by current and by living things is open to water peoples only, so land worlds reach the same steps as before.
- A water people can now leave from the sea or through ice, given current, atoms and metal.

## Needs

- Substance rows for seed grain, milk, wool and liquid water. `leaf tissue`, `animal tissue`, `aramid`, `silt` and `carbon` stand in (silicon too).
- The life web to date its tool users, and to hand the lineage to the people record, so a body comes from that species.
- A face that lists a town's buildings, doors and streets.
- An upright body plan in `makers/life/creatures`.

## Look at

- People bodies come out as the procedural creature plan: a people 1.68 m tall is 3.38 m long. A water people is 0.24 m by 0.81 m and 133 kg.
- Vent metal needs a new optional world reading, `ventMetalKg`, that nothing supplies yet.
- At 10400 y the land world holds 11.7 thousand million heads: that is the old ladder's number.
- `underwater.test.ts` changed in two lines, for the launch from the sea.
- Failing before this branch and still: the boat lines of `kept.test.ts`, `networks/cuts`, `networks/towns`, `settlements/civilisations`, `craft/round`, `dead.test.ts`, `search/facts`, `every-verb`, `moves/layout`; type errors in `app/main.ts` and two tests; `npm run rules` counts the same new places as the base.

## Gone

- The one ladder of conditions inside `developmentOf`.
- "Surface launch works for people living under water are not in yet."
