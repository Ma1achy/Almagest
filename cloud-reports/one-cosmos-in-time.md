# one-cosmos-in-time

## Works

- **Recipe cosmology, census:** causes may carry `cosmology`; every table of cosmic time follows it. The catalogue already passes it, so galaxies, mergers and satellites differ by recipe there.
- **Recipe cosmology, ripples:** `region` and `above` (`universe/address/field.ts`) take it. The catalogue does not hand it over yet (Needs 1).
- **Sight:** `universe/time/sight.ts` is the one setting (`everywhere`, `light-running`, `light-stopped`), written and read as text to the bit, with `clockOf` and `eyeOf`. `wallOf` (`time/wall.ts`) gives centre, comoving radius and temperature of first light. Verb `sight [mode] --moment TICKS --place x,y,z` (Mpc, K, Gyr), map field `universe.lightAgo` (Gyr), a `doctor` line. The page does not use it yet (Needs 5).
- **One list of satellites:** the galaxy laws list the census's companions, at `<galaxy>/satellite/<slot>`, the slot the catalogue uses.
- **Unevenness:** a census galaxy has `uneven` (1 for discs, 0 for spheroids). The drawing does not read it yet (Needs 2).
- **Mergers:** young clusters of meeting galaxies follow the tides. Nebulae and dust in the laws do not (Needs 6).

## Proof (tests)

- `universe/census/recipe-cosmology.test.ts`: one seed, three cosmologies, galaxies and ripples.
- `universe/time/proof.test.ts`: one galaxy now, as seen, and at a set time; home to first light, each step older.
- `universe/census/usual.test.ts`: usual galaxies and ripples unchanged to the bit.

## Look at

Seed 1, galaxy `7/98/-5/4/0`, clock 0, from home:
all at once 13.787 Gyr, 2.232e11 Suns in stars; light takes its time 12.542 Gyr, 2.231e11; outward is backward, set out 3 Gyr earlier, 9.788 Gyr, 1.581e11.
Wall: `sight light-running` gives 13884.5 Mpc at 2.7255 K.
No graphics card here: no picture, map field or live `doctor` was looked at.

## Needs

1. Ripples from the recipe (tried in a scratch copy: three skies from one seed, usual one unchanged):
   - `universe/web/tree.ts`: `Web` takes a cosmology and passes it to `above`, `region` and `findPeaks`.
   - `universe/web/peaks.ts`: `findPeaks` takes it for `sigmaRadiusMpc` and `collapseThreshold`.
   - `universe/catalogue/index.ts`: make `this.law` before `this.web`, and pass it.
2. `makers/cosmos/galaxy/catalogue/census-drawn.ts`: `uneven: g.uneven` in `defaultParams` (tried). It changes how census discs look.
3. These drop the cosmology because they pass `galaxiesOf(how)`: `search/field/site.ts`, `search/service.ts`, `search/distance/addressed.ts` and `tree.ts`, `session/ages/catalogue.ts` and `verb.ts`, `makers/cosmos/galaxy/laws/catalogue.ts`; check `session/universe.ts` and `session/sky/epoch-change.ts` too. Pass what `catalogueCauses` (`session/web/recipe.ts`) gives. It cannot move into `census/causes.ts`: `universe/common.ts` uses `import.meta.glob`, which `vite.config.ts` reaches through the catalogue.
4. `universe/ages/galaxy.ts` turns time into distance and back with the usual cosmology (`momentAt`, `bornGyrOf`), and `time/now.ts` `nowAt` gives the usual distance under any recipe. They must change together. `universe/catalogue/cosmology.ts` can use `cosmologyOfCauses` (`census/ladder.ts`).
5. The visit: keep `writtenSight` in saves and links (`session/saving`, `ui/saving`); take `clockOf` for the catalogue's clock; draw `wallOf` on the page; `session/web` and `session/ages` take a `Sight` in place of mode and `stoppedAt`. Their defaults differ today (`everywhere`, `light-running`); `USUAL_SIGHT` is `everywhere`.
6. `laws/nebulae.ts`: `censusAt` still answers not-in-yet for meetings; go through `families` as `structure/structures.ts` does. `laws/place.ts`: ignores the carried dust column, and takes dust-to-gas at the local radius, not at `canonicalOriginKpc`.
7. A line in `why` for cosmology and sight: `session/inquiry/facts`.

## Gone

- The counted satellite law in `structure/structures.ts`. Last in: 1affc065.
- `unevenStrengthFromBulge` (now `unevenOfBulge` in the census). Last in: 18b5ef2b.

## Numbers that changed

- Satellites from the galaxy laws: other objects, places and sizes, about ten round a Milky Way halo where there were about seven, down to haloes of 4e9 Suns (the catalogue's least).
- Census galaxy records gain `line` and `uneven`.
- Nothing else at the usual settings.

## Checks

`validate:wgsl`, `promises` and `help` pass. `rules` reports what it does on `pr/bones-2`, no more. `tsc` has the same 3 errors as the base. Failing on the base too: some of `universe/choices` and `universe/proof`, `nebular/regions/front`, `subsystems/tree`, `mw-gas`, `near/clouds`; `star-readers` passes no verdict in 240 s. The full test suite was not run.
