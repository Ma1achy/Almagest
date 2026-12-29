# Where the preset values come from

State of 24 December 2026. The table is `preset-sources.json`; `tests/unit/preset-sources.test.ts` keeps it true.

Of the 676 physical values set by the presets, the bases and the scenarios, 79 have a source, 573 are `unknown` (17 of them the values under everything) and 24 are `no measure`. Unknown means that nobody wrote down where a value came from; not that it is wrong, and not that it was taken from a held-out galaxy, but that neither can be shown. `no measure` means that the value is ours and rests on no measurement.

**Except for the eight scenes of the next section, these presets may be used to judge whether the engine draws rightly. They are no evidence that it matches real galaxies.**

## Scenes with values of ours

Sixteen galaxies are kept for evaluation only. They must not be a source, a preset, a label or a comparison target. Their list is in `tools/instrument-audit/audit.py` and `tools/morphometry/near.py`.

Three presets and a merger were first named after such galaxies, and four more scenarios had the number of one as their seed. Since 24 December their values are in `src/photometric/chosen-presets.ts`, taken from populations of hundreds of galaxies or more. Each is one ordinary member of its population, not a portrait. The old values are kept under `retired` in the table; a test fails when one returns without a source.

| Scene | First label | Old seed | Now |
|---|---|---|---|
| `spiral` | Grand design (M51 / NGC 628) | 628 | an unbarred two-armed spiral with strong arms, 10^10.5 Msun |
| `barred` | Barred spiral (NGC 1300 C1 Shocks) | 1300 | a strongly barred spiral, 10^10.6 Msun |
| `edge_on` | Edge-on with dust (NGC 891 / 4565) | 891 | a disc with a classical bulge, boxy with its bar, 10^10.7 Msun |
| `rosse_merger_parallel_tails` | Merger: the Mice (NGC 4676 Straight Tails) | 4676 | two discs, masses 1 to .8, a close parabolic pass, both turning with the orbit |
| `rosse_hand_drawn_arms`, `rosse_stellar_populations` | | 5457 | the spiral preset with three arms; with a classical bulge |
| `rosse_layered_ring_ghost` | | 4736 | the spiral preset with a weak bar and a ring |
| `rosse_stellar_streams` | | 5907 | an ordinary elliptical |

`generated/config.ts` is not edited. Its generator lies outside this repository; only the drawing settings of these scenes still come from it, so writing it anew brings no old number back.

History of the old values:

- 11 December, b46871bba: the first import, with these names. The research note in the same commit gives the pitch angle of NGC 628 as 17 degrees and of M51 as 14. The spiral preset has 17.5.
- 12 December, 2b21005ba: the numbers move to `generated/config.ts`.
- 13 December, 4307bb28d: three bulge values each of `spiral` and `barred` are derived anew, by the note in `tools/phase0/README.md` from NGC 4254 and NGC 7479.
- 19 December, cc94642a7: the held-out names leave the labels and notes. Its message says "no shipped number changes here (the re-derivations follow separately)". For the presets they did not follow.

## The values under everything

`baseGal` in `src/photometric/presets.ts` and `defaultParams` start from `INHERITED` in `chosen-presets.ts`: the values the spiral preset had until f400cb108. They were left as they are so that the new spiral moves no other scene (`tests/unit/preset-records.test.ts`). Apart from the bulge their origin is unknown, and the seed is still 628. `inherits` in the table lists what each scenario takes from them. The Milky Way takes only `ringR` and `nRings`, and draws no ring; the measured galaxies take nothing but the drawing settings.

`FREE_BY_CLASS` in `real-galaxies.ts` repeats the old arm strength, width and flocculence of the spiral preset for grand-design galaxies. `gas.json` names that preset as the reference of `dustRef` and `knotsRef`. All of these are still of unknown origin.

## Presets and scenarios of unknown origin

No physical value of these has a recorded source. Some labels name a galaxy or a simulation; that is a name, not a source.

- Presets: `flocculent`, `clumpy_vdi`, `quenched_s0`, `elliptical`, `tidal_shells`, `antennae_merger`, `cartwheel_ring`, `polar_ring`, `jellyfish_rps`, `dwarf_irr`, `einstein_lens`, `ring12`.
- Bases: `elliptical`, `merger`.
- Scenarios, for the values they set themselves: `flocculent`, `rosse_tightly_wound`, `rosse_loose_open_arms`, `rosse_ringed`, `rosse_disc_no_arms`, `elliptical`, `rosse_cigar_shaped`, `antennae_merger`, `rosse_merger_minor`, `rosse_merger_spiral_elliptical`, `rosse_merger_dry`, `rosse_merger_polar`, `rosse_merger_three_arm`, `rosse_merger_coalescing`, `rosse_sketches_torn_apart`, `einstein_lens`, `rosse_lens_einstein_cross`, `rosse_lens_cluster`, `rosse_lens_double_ring`, `rosse_lens_giant_arc`, `rosse_lens_quad`, `rosse_sketch_lensed`, `rosse_layered_star_beside`, `rosse_layered_barred_trail`, `rosse_layered_edge_star`, `rosse_layered_lensed_merger`, `rosse_star_bright`, `rosse_star_faint`, `rosse_artefact_trail`, `rosse_artefact_ghost`, `rosse_artefact_cosmic`, `rosse_deep_field`, `rosse_radio_jet`, `rosse_dusty_spiral`, `rosse_hand_wobble`, `tidal_shells`, `rosse_plates_slipped`, `tng_centaurus_a`, `dwarf_irr`.

These scenarios set no physical value of their own and are as good as their preset: `clumpy_vdi`, `quenched_s0`, `cartwheel_ring`, `polar_ring`, `jellyfish_rps`, `ring12`.

Not in the table: the Milky Way and the measured galaxies, which give their sources in `milky-way.ts` and `real-galaxies.ts`, and the Galaxy Zoo archetypes, which are computed from votes. What they take over from the spiral preset is covered by the section above.

## Changing a value

1. Write the source into `sources` in `preset-sources.json`, with enough to find it again. Not a held-out galaxy.
2. Enter the new value and the name of its source.
3. Lower `UNKNOWN` in the test by the number of values that now have a source. It never goes up. Values of ours go into `chosen-presets.ts`, never into the generated file.

The test compares every entry with the engine's own value. A new value without an entry fails, and so does a changed one. It cannot tell whether a source is true, or whether it says what the entry claims.
