# Where the preset values come from

State of 24 December 2026. The table is `preset-sources.json`; `tests/unit/preset-sources.test.ts` keeps it true.

Of the 670 physical values set by the presets, the two bases and the scenarios, 6 have a recorded source. The other 664 are marked `unknown`: nobody wrote down where they came from. Unknown does not mean wrong, and it does not mean taken from a held-out galaxy. It means that neither can be shown.

**Until that is mended these presets may be used to judge whether the engine draws rightly. They are no evidence that it matches real galaxies.**

## Presets first named after held-out galaxies

Sixteen galaxies are kept for evaluation only. They must not be a source, a preset, a label or a comparison target. Their list is in `tools/instrument-audit/audit.py` and `tools/morphometry/near.py`.

| Preset | Seed | First label (b46871bba, 11 December) | Values since then |
|---|---|---|---|
| `spiral` | 628 | Grand design (M51 / NGC 628) | `bulge`, `bulgeSize`, `sersicN` derived anew on 13 December; all others unchanged |
| `barred` | 1300 | Barred spiral (NGC 1300 C1 Shocks) | the same three derived anew on 13 December; all others unchanged |
| `edge_on` | 891 | Edge-on with dust (NGC 891 / 4565) | all unchanged |
| `merger_parallel_tails` | 4676 | Merger: the Mice (NGC 4676 Straight Tails) | all unchanged |

- 11 December, b46871bba: the first import, with these names. The research note in the same commit gives the pitch angle of NGC 628 as 17 degrees and of M51 as 14. The spiral preset has 17.5.
- 12 December, 2b21005ba: the numbers move to `generated/config.ts`.
- 13 December, 4307bb28d: three bulge values each of `spiral` and `barred` are derived anew, by the note in `tools/phase0/README.md` from NGC 4254 and NGC 7479.
- 19 December, cc94642a7: the held-out names leave the labels and notes. Its message says "no shipped number changes here (the re-derivations follow separately)". For the presets they did not follow.

Four more scenarios have the number of a held-out galaxy as their seed. Their first labels did not name it, and their origin has not been looked into: `hand_drawn_arms` and `stellar_populations` (5457), `layered_ring_ghost` (4736), `stellar_streams` (5907).

## The spiral preset is under everything

`baseGal` in `src/photometric/presets.ts` starts from a copy of the spiral preset. The elliptical and merger bases, the Milky Way and the measured galaxies go through it. Whatever they do not set themselves is a value of the spiral preset.

## Presets and scenarios of unknown origin

No physical value of these has a recorded source. Some labels name a galaxy or a simulation; that is a name, not a source.

- Presets: `flocculent`, `clumpy_vdi`, `edge_on`, `quenched_s0`, `elliptical`, `tidal_shells`, `antennae_merger`, `cartwheel_ring`, `polar_ring`, `jellyfish_rps`, `dwarf_irr`, `einstein_lens`, `ring12`.
- Bases: `elliptical`, `merger`.
- Scenarios, for the values they set themselves: `spiral`, `barred`, `flocculent`, `hand_drawn_arms`, `tightly_wound`, `loose_open_arms`, `ringed`, `disc_no_arms`, `elliptical`, `cigar_shaped`, `edge_on`, `merger_parallel_tails`, `antennae_merger`, `merger_minor`, `merger_spiral_elliptical`, `merger_dry`, `merger_polar`, `merger_three_arm`, `merger_coalescing`, `sketches_torn_apart`, `einstein_lens`, `lens_einstein_cross`, `lens_cluster`, `lens_double_ring`, `lens_giant_arc`, `lens_quad`, `sketch_lensed`, `layered_star_beside`, `layered_barred_trail`, `layered_edge_star`, `layered_lensed_merger`, `layered_ring_ghost`, `star_bright`, `star_faint`, `artefact_trail`, `artefact_ghost`, `artefact_cosmic`, `deep_field`, `radio_jet`, `stellar_streams`, `dusty_spiral`, `hand_wobble`, `tidal_shells`, `plates_slipped`, `stellar_populations`, `tng_centaurus_a`, `dwarf_irr`.

In part: the presets `spiral` and `barred`, all but the three bulge values.

These scenarios set no physical value of their own and are as good as their preset: `clumpy_vdi`, `quenched_s0`, `cartwheel_ring`, `polar_ring`, `jellyfish_rps`, `ring12`.

Not in the table: the Milky Way and the measured galaxies, which give their sources in `milky-way.ts` and `real-galaxies.ts`, and the Galaxy Zoo archetypes, which are computed from votes. What they take over from the spiral preset is covered by the section above.

## Changing a value

1. Write the source into `sources` in `preset-sources.json`, with enough to find it again. Not a held-out galaxy.
2. Enter the new value and the name of its source.
3. Lower `UNKNOWN` in the test by the number of values that now have a source. It never goes up.

The test compares every entry with the engine's own value. A new value without an entry fails, and so does a changed one. It cannot tell whether a source is true, or whether it says what the entry claims.
