# Port of the mends

Reference: 11-gallery (from the Sun inward), sunwide-look-gallery, arm-look-gallery, face26, edge26; falls short, the engine once drew the dust better; missing: the dust's threads, the net above an arm, flecks and lane, and film on a galaxy, which gives an even grey.

Branch cloud/port-mends, from foundation-next. Work in progress: parts without a section below are not begun.

| # | part | state |
|---|---|---|
| 1 | faults found by cloud/bug-hunt | done |
| 2 | views of the numbers | open |
| 3 | colours of the bands | open |
| 4 | the camera's node graph | open |
| 5 | dust shafts | open |
| 6 | check of auto exposure | open |
| 7 | zodiacal light round every star with dust | open |
| 8 | young clusters without jumps | open |

## 1. Faults found by cloud/bug-hunt

Each of the thirteen commits was held against today's code. Nine are mended here (one of them is a test only), four needed nothing.

| Commit | Fault | Today | Test |
|---|---|---|---|
| 7bd00b9d | Light of records outside the view was lost | Already in | lod-light |
| 49012337, 29d9772d | Refined packets left their population: the light of ellipticals and lens galaxies (under 1000 records) fell by an eighth to a fifth | **Mended.** Checked on elliptical, einstein_lens and lens_cluster. merger_dry now has 1042 records and refines nothing | lod-light, splat-word-carrier |
| 3ea174db | A placed cluster's light was off by its galaxy's scale (mergers, 0.70 to 1.30) | **Mended** | vt-cluster |
| 0d259fb0 | In a 16 x 2 tile that mixes a dense ray and a light ray through several galaxies, only the first galaxy was marched | **Mended** | march-kernels |
| f05ff6ee | Columns at the right edge stayed empty after a small resize | Gone: the stripe's key now holds the width. The test was taken over | march-kernels |
| bdf0b8b9 | While a new galaxy is built the old clusters shone with the new catalogue's light; the dust switch rebuilt the whole tree | **Mended**, also in the list the planetary nebulae are joined to, which did not exist then. Clusters are missing during a build | vt-scene-swap |
| f2f42883 | Infrared and He I lines of ionised gas missing | Already in, since extended | nebular-infrared |
| 8670df1d | Film scattered dust light with the filters of the survey it replaced | **Mended** | grain-optics |
| c32dc2c7 | Wide point spreads were normalised wrongly at the frame's edge, and passed the binding limit from 3440 pixels on | **Mended** | telescope-wide |
| 1da70e52 | Metering a still frame twice read empty bins | **Mended** | telescope-wide |
| ec642ad4 | Filter layers leaked their planes and uploaded kernels nobody read (36 MiB a layer at 1080p) | **Mended** | telescope-wide |
| a019daaf | Dust saw 4 to 63 % of a compact bulge's light | Gone: that pass was replaced by the starlight table. Its grid holds 1.00, 0.96, 1.04 and 1.00 of the bulge in spiral, barred, milky_way and real_m33. New test | starlight-bulge |

These are mends of the usual picture, not of a switch. Pictures change where the fault was: ellipticals and lens galaxies, mergers, film with dust, edges of wide point spreads.

## From the join (24 December 2026)

Part 1 is joined at 350165e85, nothing changed. The next parts can come one by one as they are ready; each is read by itself.
