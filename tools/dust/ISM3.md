# ISM round 3

## Integration

The SHA-256 witnesses at 15999ca reproduced before integration. In the merge with 294f61b all 8,938 spiral and 9,706 barred seed words survived. Redistribution changed positions, shapes and light in the packed stellar records. Ionised sites move with their parent associations and dust responds to both the new vertical moment and heating. The old hashes therefore describe a different model.

A separate camera toggle changed spiral absorption by 0.0415%. The analytic substitute for reserved field light had a different distribution. Depositing that light at the corresponding unresolved field sites in the heating and vertical solves brought the toggle back within tolerance. The integrated baseline is 248f377f. The second witness update includes the changed dust columns, sheet orientations, central birth weights and compact H II packets described below.

## Matched views

Production WebGPU, spiral seed 628, g1b=1, ideal space Auto with Hα. For the observing geometry and metric definitions see [round 2](ISM2.md). The PHANGS and ESO images serve as visual references. The model is a procedural analogue.

| Measurement | Integrated | Round 3 | Reference |
|---|---:|---:|---:|
| S5 median extinction (mag) | 1.79 | 1.60 | 2.03 |
| S5 90th percentile (mag) | 11.08 | 10.94 | |
| S5 granularity | .323 | .387 | .381 |
| S5 log column power slope | −2.23 | −2.07 | −2.10 |
| S5 bright local maxima | 102 | 1,235 | |
| Extinction peaks per radial cut | 4.40 | 5.04 | |
| Median peak width (pc) | 136 | 122 | |
| Fitted dust scale / stellar scale | 5.15 | 3.67 | |

The 900 × 900 external view uses 15.77 Mpc, inclination 44.7° and 15.27 pc per pixel. The last two peak measurements use **extinction** at 360 position angles over 1.2–4.2 kpc, with the round 2 filter and thresholds. HST colour widths are a different observable. The scale fit uses the face-on catalogue at 1–3 stellar scale lengths. The outer taper starts at 0.82 R25. The extrapolated optical depths for 628, 891 and 1300 are 1.147, 1.495 and 1.257. A steeper trial exceeded the 1.5 limit. Median immersed extinction remains low. Arms still look smoother than PHANGS.

Disabling the H II module left a red centre. Removing narrowband light cleared it. Two artificial young bar lights scattered narrowband flux through the bulge even without a nuclear ring. Their power now follows ring activity. Ordinary births taper in the hot centre, and OB envelopes no longer duplicate recombination light. Compact fronts use clump densities and retain coeval continuum. They no longer inherit the dust size floor. The top 50 sources within 6 kpc have median nearest-neighbour distance 258 → 298 pc after 43 pc grouping, using intrinsic line excess. Several bright complexes still line up more regularly than in the ESO panorama.

Inside the disc, nearby dust samples use physical distances to avoid stretching the turbulence along grazing rays. Narrow corrugated molecular ridges have crossing segments. The octree samples local stars more deeply. The faint tail uses statistical points on fixed galaxy-frame planes with unit expected flux. Visible maxima include that texture and depend on exposure. Ideal Auto applies filter white balance and a one-stop immersed lift.

## Editing

In a 37-control probe, match catalogue IDs and add light changes and luminosity-weighted displacements. Halve a 0.1% forward step twice, with a 0.1 floor on the control scale. Flag distances that fail to shrink by 20% plus a 1e-6 allowance. Seven inherited flags remain across the model boundary and merger path. Prolate is boolean. Polar ring, collisional ring and ram pressure switch path at zero. Merger mass ratio, pericentre and tilt remain nonconvergent in this probe. Stellar time now passes. No newly flagged control.

The extended associations made eager spatial indexing expensive. Gathering visited buckets in catalogue order retains the first 24 candidates before spherical rejection. The eager and lazy versions yielded identical SHA-256 values over the S5 star and weight buffers (7,284 primitives).

Production Chrome WebGPU, default model, fixed exposure and frozen detector noise. The edit harness adds a gas fraction change to .32 immediately after mass. Each row gives median milliseconds to first queue completion in order of preset, mass, gas, knots, bar, arms, seed and merger time. The phone viewport is 390 × 844 DPR 3 on the host GPU. Desktop is 1920 × 1080. Alternate build order between runs. Compare within each pair of rows on this shared machine.

| View | Build | Pairs | Median times (ms) |
|---|---|---:|---|
| Desktop | 15999ca | 3 | 94 85 90 91 72 84 97 108 |
| Desktop | 248f377f | 3 | 172 149 131 128 125 117 121 125 |
| Phone | 15999ca | 3 | 85 84 81 75 68 60 77 86 |
| Phone | 248f377f | 3 | 164 140 102 99 93 107 94 125 |
| Desktop | 15999ca | 6 | 95 84 94 100 91 84 97 108 |
| Desktop | Round 3 | 6 | 96 88 91 86 79 90 97 104 |
| Phone | 15999ca | 6 | 76 67 68 74 64 67 75 89 |
| Phone | Round 3 | 6 | 75 66 69 67 56 56 70 76 |

Rounded settled medians match first completion in the six-pair run. Pooled desktop median falls from 95.8 to 91.8 ms and phone from 71.6 to 67.9 ms. Desktop arms and mass rise by 6 and 4 ms respectively. These measurements do not establish parity for every edit.

Both revisions passed typecheck, production build, all 34 WGSL checks, all 44 desktop survey fields and the full unit suite with a 120 s per-test timeout (486 at integration, 488 after the new regressions).
