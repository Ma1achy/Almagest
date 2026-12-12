# P2 tile costs

Offline replay of the saved U4 occupancy maps from the 1,920 × 1,080 diagnostic
views (`diag-tiles` and `diag-tiles2`, 8,160 tiles). The old retained counts are
from one capture and can vary with scatter order. The remaining columns are
calculated from its multi and star counts. These are work estimates, not GPU times.

| View | Peak demand | Old retained | Full pairs | Tiles over 4,096 | Merge passes summed across tiles | Entries written by merges |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| s2_faceon | 1,343 | 443,879 | 443,879 | 0 | 0 | 0 |
| s1_distant | 5,222 | 77,739 | 85,901 | 2 | 2 | 10,265 |
| s6_frame12 | 4,273 | 82,640 | 86,275 | 1 | 1 | 4,273 |
| s6_frame24 | 2,967 | 254,232 | 254,232 | 0 | 0 | 0 |
| antennae_late | 8,501 | 651,768 | 677,024 | 15 | 16 | 94,809 |

All five fit the 33,554,432-word pool, including one scratch word per entry
in tiles over 4,096. Each merge level writes the full tile once. For example,
the busiest Antennae tile merges three runs in two passes. Its two slices
occupy 68,008 bytes. The old single/star limit can affect tiles below 4,096.
Camera, survey and viewport affect occupancy, so use each golden's own mask.

## GPU verification

With the usual GPU lock configured, run from photoreal.

```sh
node tools/perf/diagnose.mjs tiles --out /tmp/p2-full
node tools/perf/diagnose.mjs tiles --only s1_distant,antennae_late --pool-words 4096 --out /tmp/p2-spill
npm run perf
```

Check zero rejected and excess pairs, positive spill counts in the forced
run, and identical retained arrays and decoded pixels between both runs.
Red and green in the mask mark historical local budget losses. Blue marks
spill tiles. Compare fixed-exposure raw raster bytes against b568cd2 before
downstream optics or exposure can spread differences. Repeat captures to
check determinism. Compare the same hardware's perf distributions for
sort, raster and frame time against b568cd2. The diagnostic summary includes
the last available timestamp sample when supported. Spill gathering, sorting
and integration all count towards raster time.
