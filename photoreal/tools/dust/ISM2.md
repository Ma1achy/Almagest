# ISM and structure integration

The two parents are 30dad89 and 6fb3688. Gas hosts now draw the structures first. H II emission consumes their ObRootDonorCapture records (including metallicity, 3D displacement, age and r luminosity). Standalone gas studies use the same emitter in a private buffer. Only the first 512 stable candidate ranks are traced. Ionising weights taper to zero by 12 Myr. The effective rate per region assumes eight regions per complex. This is a prior, not a measured ionising spectrum. The recombination budget is still set by H₂. Swept shells and local heating join by candidate rank, since a compacted list of young regions has gaps.

The complex geometry, stellar time, smooth corotation and cached column responses come from the structure parent. Both fractional gas endpoints evaluate integral patterns. The upper endpoint used to inherit a fractional phase. Gas-free isolated hosts bypass the logarithmic HI size prior and emit no dust or H II. Non-equilibrium progenitors retain the historical dust treatment. These are outside the scope of the equilibrium solver.

## Catalogue pins at integration

* Spiral 8dedd664 → a7bd3fc24d6bc9984b36f48dd7f810642f431d4ea461811458dc39975cdf8257. The shared SSP mass budget, evolving wave and new shock coordinates replace the old logarithmic ridge and independent cluster draw. Seed 628 now has 77 active OB parents, 8,674 packed records and a 4.71551 kpc unit.
* Barred 45880b81 → 675253ce06accfa2309f30b3fa079f09c6bbb8f1e1eaff92228586646efafd95. The new bar potential, ring geometry and corotation move shock sites. OB ages and the molecular parent join change heating and extinction. Seed 1300 now has 9,514 records and a 4.43428 kpc unit.

Both hashes include the OB-before-HII draw order. No image anchors or legacy hashes were regenerated. Direct whole-buffer SHA comparisons against 6fb3688 with g2=0 matched spiral, barred, elliptical and Antennae. With g2=1 elliptical still matches. Antennae differs from forced G2 because the new isolated-host condition excludes merger dust from that flag. The default merger remains on the legacy path.

## Integration checks

The 44 desktop survey/hardware views ran through field.spec.ts. TypeScript and 34 shader validations passed. The first unit pass hit host contention and timeouts. Separate retries passed. ism-continuity.test.ts checks donor coordinates at three epochs, phase mass ranks, the empty endpoint and local edits. For a separate combined scan we compared packed positions and softplus luminosities using frame, component, archetype and seed ID. Change is absolute flux change plus common flux times displacement in scene units, divided by initial luminosity. Steps were 0.001 × max(0.1, parameter), halved twice. All 33 isolated numeric probes and merger time converged. Seed, winding, toggles, tiers and categorical choices are discrete. The three other merger probes failed on both branches with identical values. Mass ratio .7 gave .0178/.0183/.0719, pericentre 1.2 gave .0673/.0396/.0342 and tilt 25 gave .0167/.0232/.0147. Arm count at 2 improved from .2176/.2173/.2172 to .000482/.000242/.000120. These local measurements cannot establish global continuity.

Production Chrome, three alternated pairs using ism-edits.mjs plus a direct gas fraction edit to .32 after mass. Each sequence below reports median first queue completions in ms for preset, mass, gas fraction, knots, bar, arms, seed and merger time. Phone means host GPU at 390 × 844 DPR 3. Cost variance was high on this shared machine.

| Configuration | Desktop | Phone viewport |
|---|---|---|
| 6fb3688 default | 85 83 69 62 68 66 78 109 | 64 54 46 51 51 52 58 84 |
| Combined default | 94 83 96 84 73 88 96 108 | 77 69 70 68 59 56 75 88 |
| 6fb3688 forced G2 | 150 110 129 100 92 120 111 140 | 120 91 93 112 87 83 84 92 |
| Combined paired with forced G2 | 107 132 124 97 92 102 114 133 | 101 92 100 96 82 81 101 102 |

The default change costs real time. The forced-G2 comparison is mixed. The latency gate remains open.
