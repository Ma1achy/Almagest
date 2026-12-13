# ISM round 9

I reproduced both packed catalogue hashes at 68873395 before changing the gas model. The two default structures here include structure round 8. All comparisons use that same geometry. A field name identifies an observation, never a bar or an arm prescription.

## Cloud populations

The shared OB and cloud index is now a cumulative abundance rank. Invert the local truncated power law at (rank + ½) divided by the available molecular mass. Shock capture continuously interpolates the existing differential slopes of −2.4 and −1.7 and the 2.5-fold change in upper mass. Two neighbouring ranks can exchange mass order. Growing the catalogue preserves the prefix. Pressure sets the radius via M = πR²Σ. Away from a front, the share of gas available to form bound clouds rises from half to unity across 20–65 solar masses per square parsec. That transition is a modelling choice.

The molecular mass left over after the resolved ranks feeds the diffuse phase. This is a global reservoir. Material does not have to stay in its original annulus. A dispersed association can spread for most of a cloud lifetime, with a seeded factor of two either side of the nominal cloud width. Loose cold packets have a wider footprint, little shear and lower internal variance. Compressed sheets stay narrow. Overlapping packets share a projected turbulent column sampled once per pixel outside the splat loop. An antisymmetric difference between two filtered samples bounds the modulation. Its expectation is unity under exchange of the samples. Individual realizations can deviate. A thicker layer or a lower peak column dilutes that signal. Grazing views and the fly camera retain the local volume model.

The 1 kpc arm mask and radial limits follow [round 8](ISM8.md). The table gives medians over seeds 628, 1300, 1365, 3627, 4535, 1566, 715 and 42 with 4,600 dust slots. For each seed, sum resolved GMC masses by centroid, then divide interarm by total resolved mass within the annulus. The opacity statistic uses all interarm dust packets before overlap and filtering. The 10–40% target is an approximate population constraint. No CO conversion or catalogue completeness correction is applied.

| Model | Interarm share | Median cloud mass there (solar) | Median physical radius (pc) | Packet τV, 16 / 50 / 84 percentiles |
| --- | ---: | ---: | ---: | ---: |
| Spiral r8 | 34.3% | 475,000 | 52 | .164 / .839 / 1.592 |
| Spiral r9 | 18.2% | 234,000 | 36 | .062 / .168 / .429 |
| Barred r8 | 59.9% | 306,000 | 54 | .100 / .545 / 1.521 |
| Barred r9 | 37.9% | 143,000 | 36 | .048 / .110 / .327 |

The new individual shares span 11.2–19.9% and 27.4–40.1%. In the default spiral and barred discs respectively, resolved clouds supply 34.8% and 34.7% of interarm molecular dust, or 11.7% and 5.5% of **all** interarm dust. Arm to interarm dust surface density ratios are 4.71 and 2.74.

## PHANGS–HST comparison

I used the central 2,400² pixels of each [MAST PHANGS–HST v1 science image](https://archive.stsci.edu/hlsps/phangs-hst/), averaged in 4 × 4 blocks. Adopted distances are 9.84, 19.57, 11.32, 15.77 and 17.7 Mpc in table order. B is F435W for NGC 628c and F438W elsewhere. V and I are F555W and F814W. The model uses ACS F435W, **F555W** and F814W through custom bands. The standard ACS BVI preset uses F606W, so the B−V baseline here also uses a fresh render.

For a common comparison use a 4 kpc square on the sky, 16 pc sampling, Gaussian σ = 30 pc and a 300 pc local background. Smooth flux first, correcting for the input pixel's box variance. Mask incomplete coverage. The instrumental PSF is assumed small compared with the smoothing kernel. The files can be offset from the nucleus and include detector gaps. The models are two representative discs, not fits to the five individual pointings. Local E(B−V) is the B−V residual. It includes changes in stellar populations and foreground light. It cannot measure absolute reddening.

Count eight-connected regions where B dims by more than .05 mag and B−I reddens by more than .05 mag relative to the local background. Drop truncated components and equivalent circular diameters below 64 pc. Contrast is the peak B deficit. Triples are 16th, 50th and 84th percentiles. Widths use the [round 7](ISM7.md) radial peak cuts applied on the common sky grid.

| Field | Usable kpc² | Counts 64–128 / 128–256 / ≥256 pc | Diameter pc | Contrast mag | Local E(B−V) mag | Median B−I / B−V width pc |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| NGC 628c | 11.78 | 5 / 2 / 2 | 85 / 114 / 262 | .142 / .255 / .480 | −.064 / .038 / .183 | 122 / 138 |
| NGC 1365 | 15.91 | 13 / 4 / 5 | 84 / 109 / 265 | .170 / .293 / .424 | −.069 / .036 / .255 | 140 / 148 |
| NGC 3627 mosaic | 16 | 20 / 8 / 4 | 83 / 116 / 196 | .222 / .311 / .504 | −.057 / .003 / .088 | 160 / 194 |
| NGC 4535 | 12.61 | 9 / 0 / 0 | 68 / 74 / 87 | .177 / .243 / .268 | −.077 / .074 / .314 | 116 / 107 |
| NGC 1566 | 15.99 | 7 / 4 / 1 | 84 / 103 / 209 | .143 / .215 / .305 | −.054 / .028 / .128 | 153 / 173 |
| Spiral r8 | 16 | 16 / 14 / 12 | 79 / 171 / 415 | .186 / .337 / .509 | −.022 / .012 / .042 | 177 / 278 |
| Spiral r9 | 16 | 23 / 22 / 13 | 107 / 149 / 294 | .216 / .409 / .682 | −.016 / .014 / .047 | 117 / 173 |
| Barred r8 | 16 | 17 / 14 / 10 | 92 / 136 / 347 | .234 / .351 / .665 | −.025 / .001 / .032 | 225 / 319 |
| Barred r9 | 16 | 23 / 22 / 15 | 83 / 153 / 291 | .187 / .411 / .615 | −.024 / .000 / .028 | 120 / 141 |

**The centres still have too many high-contrast structures.** The spread in local B−V remains small. The component counts depend on threshold and merging. They do not establish a power law in the images. On the original wider cuts, B−I widths change from 225 to 163 pc and 214 to 148 pc versus 127, 129, 158, 113 and 140 pc in the five fields. The spiral is still 5 pc above the upper end. B−V changes from 320 to 291 and 350 to 245 pc versus 105–192 pc.

## Interarm visibility

For the model alone, deproject each region's centroid into the arm mask, stopping at 6.5 kpc or corotation, whichever comes first. Use the native 15.29 pc sampling and the same thresholds. These areas are 65.91 and 21.46 kpc² on the sky. Count τV above one after smoothing with σ = 30 pc.

| Disc | Counts 64–128 / 128–256 / 256–512 / ≥512 pc | Peak B deficit mag | Count ≥.5 mag | Area with τV > 1 |
| --- | ---: | ---: | ---: | ---: |
| Spiral r8 | 50 / 51 / 52 / 18 | .208 / .394 / .713 | 60 | 17.0% |
| Spiral r9 | 130 / 83 / 64 / 9 | .181 / .292 / .471 | 37 | 10.3% |
| Barred r8 | 24 / 19 / 12 / 6 | .271 / .408 / .714 | 22 | 10.8% |
| Barred r9 | 49 / 25 / 12 / 4 | .221 / .309 / .486 | 11 | 3.8% |

There are more faint detections, especially below 128 pc, and fewer dark ones. I inspected both display renders through the iterations. Smoothing the envelopes alone removed the dashes but widened B−I to 286 and 380 pc. An unperturbed sheared field produced conspicuous concentric arcs. Full modulation across the diffuse foreground gave narrower cuts but too much texture between the arms. The final model damps that signal in tenuous material.

## Reproduction

Use [the round 7 file layout](ISM7.md) with NGC 1566 included. Render at PA and azimuth zero with the default presets, literal geometry, 900², 0.20″ pixels, 15.77 Mpc, z = 0, no deep field and inclinations 44.7° and 24°. Read back planar I/V/B scene flux and τV. The separate display pairs use 1,200² HST + Hα, Ideal camera, fixed noise, manual exposure scale .215, film time 600 s and zoom 2.45 and 2.30. From photoreal run the following, with DIR set to the input directory.

```sh
node_modules/.bin/vite-node tools/dust/arm-mask.ts > "$DIR/arm-mask.json"
python3 tools/dust/morphology.py "$DIR" before after
```

## Verification

Production Vite build, TypeScript, 34 WGSL files, 520 photoreal unit tests and 11 Python tests passed. The root suite passed 970 tests with one skip in a temporary copy. I decoded the volume path in the two root tests that read URL pathnames. The repository's root tests are unchanged. Both galaxy presets passed the new arm mask and opacity checks. Existing budget, association and edit continuity checks still pass.

Browser tests used production previews on separate ports and the parity fixtures from Galaxy-JEPA 048f4d3. Desktop S5 extinction, texture footprints and all eight PyTorch parity scenes passed. Two checks failed on the candidate and also reproduced at 68873395.

* The inspector read ideal_space immediately after switching to JWST. This passed in the baseline's full run but failed in three subsequent repetitions on each build.
* The gallery requires orbit, zoom and fly times below 16.67 ms. On the shared host, orbit averaged 43.13 → 42.38 ms, deep zoom 201.14 → 144.99 ms, flight 44.57 → 36.53 ms and slider scrubbing 43.06 → 43.75 ms. The runs had different concurrent loads. The timings do not establish a speedup or 60 fps.

Playwright passed 30 of 32 on the candidate, including both iPhone WebKit cases. The baseline passed 31 of 32. No quality settings or thresholds were reduced.

I ran tools/perf/ism-edits.mjs four times with build order reversed on alternate runs. Each build received 84 edits per viewport. Time to first completed GPU submission in ms follows. Warm results omit the first set of seven edits in each new page. These are host measurements at two viewport sizes.

| Viewport | Median r8 → r9 | 90th percentile r8 → r9 | Warm median r8 → r9 | Warm 90th percentile r8 → r9 |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 37.5 → 38.8 | 93.3 → 113.5 | 32.9 → 34.1 | 44.0 → 47.5 |
| Phone | 19.3 → 19.5 | 88.4 → 80.8 | 17.1 → 17.2 | 30.8 → 32.5 |

Desktop tail latency is higher in this sample. The renderer keeps the same catalogue counts and refinement levels. The shared field adds three filtered texture reads per eligible pixel, independent of the number of overlapping packets.
