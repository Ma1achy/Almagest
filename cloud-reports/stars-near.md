# stars-near

No graphics card: speed and pictures are not judged. Nothing here is drawn yet.

## Works, and how to ask

- Skin, cells, spots, loops, flares and wind of a living star, at any cell width and date:
  `stellar surface ADDRESS --spot LAT,LON --cell M --height M --distance M`; `why` in the answer; map field `star.temperature`; `doctor`.
  Wind is given in the plane of the star's equator at longitude 0. A dead star's wind is refused.
- Close pairs from two stars to one, by date: `stellar close contact-pair|envelope-pair|envelope-merger --gyr G`.
  These are kept pairs; no catalogue pair is read yet (Needs).
- White dwarf to black dwarf: `stellar cooling SUNS --gyr G` (0.6 suns: black after some 900 thousand million years).
- Star life, off by default: `star-life history --years 1000 --points 101` on the star of the visit (one cell lands at year 0, no hunter);
  `star-life light --um U`; `doctor`.

## Proofs

- One star from whole face to a 1 km cell: `tests/unit/kinds/cosmos/star/surface-reading.test.ts`.
- One infected star over a thousand years: `tests/unit/makers/life/star-life/thousand-years.test.ts`.
- One pair from two stars to one: `tests/unit/universe/systems/stars/close-pair.test.ts`.

## To look at

- Living red dwarf: `stellar surface '10/273/448/247/0>14/0/-1/-1/1535' --spot 10,20 --cell 1000`, date 0.
- White dwarf (no cells, no wind): the same at `10/273/448/247/0>14/-1/0/-1/4137`.
- Pair in contact: `stellar close contact-pair --gyr 5.4`; one star: `--gyr 5.5`.

## Tickets

- #90: the drawn curved path stays (comment on the ticket). The second band is still 15 um: `constants.ts` gives 15 on purpose
  (HITRAN), the ticket's text asks for 18.31. Not changed; the owner's call.
- #91: about 8 light years near the Sun by dust, as joined. Fixed: arrivals depended on which star asked.
- #103: one law in `cell/light.ts`. Black at every wavelength but the line, clear and unwarmed within it.
- #147: nothing drawn (Needs).

## Numbers that changed, and why

- Light at 25.984 um now passes a mat (was dimmed like the rest): #103. One expectation in `laws.test.ts` changed with it.
- Arrival years of the spread where bright stars stood more than 60 pc from the origin: each star's sky now holds only stars
  the outbreak can reach, so that every asker gets the same years.

## Left, and rough

- The surface answers are not matched to the picture: the drawn granules are other noise, and stars unlike the Sun are
  drawn with the spots of `magnetism/star/spots.ts` while the reading uses the pairs of the field.
- Estimates, labelled in the code: height of the rise to corona, width at which a contact pair spills (1.2 lobes),
  length of the envelope plunge, share and binding of the lifted envelope.
- In a contact pair the masses are held as they are; no gas is moved between the two.
- World cooling uses an Earth's climate at each wet world's light.

## Needs

- `src/engine/render/star-life`: draw growth, line, veils, sparks, cells and cooled worlds on the new page (#147).
- `src/makers/cosmos/galaxy/subsystems/stars`: the star tree's `starLife.locate` and `within`, without which
  `star-life inspect` answers part-not-in-yet.
- `src/universe/systems/make.ts`: seed contact pairs (it now redraws any pair that would merge).
- `src/universe/ages/system.ts`: go on past a star that swells over its companion, using `systems/stars/close-pair.ts`.
- `src/universe/ages/stellar-track.ts`: use `systems/stars/cooling.ts` (it holds a copy of that law) and name the black dwarf.
- `src/makers/cosmos/magnetism/star/surface.ts`: export the umbra's share of a spot; `kinds/cosmos/star/sampled/skin.ts` repeats it.

## Gone

- The copy of the white-dwarf law in `systems/stars/remnant.ts`, now in `cooling.ts`. Last in: a74379c8
- `transmittedAtWavelength` in star-life `constants.ts`, now in `cell/light.ts`. Last in: 761528bb

## Checks

- Pass: WGSL (284 files), `promises`, CLI `help`, the binding check on the move commit.
- `tsc`: 3 errors, all there before (`app/main.ts`, two tests of farmland and minds).
- `rules`: no new place; the list was already failing before this branch.
- Failing before and after: 17 tests in `tests/unit/session`, and `retraces a catalogue system from cloud to white dwarf`
  in `tests/unit/universe/ages`.
- Of the 121 other test files that import my files, 8 tests fail the same way without this branch: galaxy `tree`,
  vegetation `stands`, `search` (2), `dated-system`, `saving/asks`, `universe/choices` (2).
- The whole of `test:unit` was not run.
- Three stale stand-ins in my tests of `wired.test.ts` and `feeding/inspect.test.ts` were failing before; mended.
