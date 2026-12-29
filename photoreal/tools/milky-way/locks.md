# Milky Way reference locks

The previous locks came from the viewer. For each check that exceeded its old tolerance, the replacement below comes from the sky measurement alone. Unchanged entries retain their regression values. The tolerance rules are unchanged.

Run `sky.py` with the earth-view directory, Planck GNILC opacity map and LAMBDA H-alpha map, in that order. The tangent plane, central strips and 240 × 160 grid match the spec. The display-based reference columns printed by the harness are historical comparisons.

* **Gaia** uses CDS I/355/gaiadr3 linear G, BP and RP flux maps. G is relative to the centre. BP/RP uses the [Gaia DR3 AB zero points](https://gea.esac.esa.int/archive/documentation/GDR3/Data_processing/chap_cu5pho/cu5pho_sec_photProc/cu5pho_ssec_photCal.html).
* **Planck** uses PR2 GNILC τ353 in Galactic RING order, with A_V = 3.1 × 14900 × τ353. The SFD98 comparison uses only the common footprint. In the two polar fields A_V is 0.04027 and 0.03936. At +20° and −20° the full fields give 1.406 and 0.2623. On the SFD overlap Planck gives 1.672 and 0.2449 versus SFD 1.917 and 0.3058.
* **Finkbeiner** uses the 2003 LAMBDA composite, normalized to the central field. The viewer estimates the line with a filter difference.
* **Gaia counts** are the Gaia DR3 catalogue counts per deg² already in REFERENCE for G = 16–18, in a 0.2° cone. The viewer counts image peaks, which can include unresolved glow. These two observables can disagree substantially.

| l, b (deg) | Metric | Old → new | Source |
|---|---|---|---|
| 0,90 | sb | 0.02345 → 0.04939 | Gaia |
| 0,90 | bOverR | 0.4955 → 0.6602 | Gaia |
| 0,90 | halpha | 0.005293 → 0.01466 | Finkbeiner |
| 0,90 | medianAv | 0.2361 → 0.04027 | Planck |
| 0,-90 | sb | 0.0374 → 0.09034 | Gaia |
| 0,-90 | halpha | 0.005021 → 0.01543 | Finkbeiner |
| 0,-90 | medianAv | 0.09178 → 0.03936 | Planck |
| 0,20 | sb | 0.2161 → 0.1351 | Gaia |
| 0,20 | bOverR | 0.5231 → 0.4246 | Gaia |
| 0,20 | halpha | 0.04111 → 0.7035 | Finkbeiner |
| 0,20 | fwhmDeg | 1.395 → 0.4624 | Planck |
| 0,20 | darkFraction | 0.001687 → 0.7463 | Planck |
| 0,20 | medianAv | 0.2335 → 1.406 | Planck |
| 0,-20 | bOverR | 0.5088 → 0.4739 | Gaia |
| 0,-20 | sb | 0.2305 → 0.2292 | Gaia |
| 0,-20 | halpha | 0.04613 → 0.07477 | Finkbeiner |
| 0,-20 | fwhmDeg | 2.101 → 0.4624 | Planck |
| 0,-20 | medianAv | 0.2602 → 0.2623 | Planck |
| 0,5 | bOverR | 0.2503 → 0.2295 | Gaia |
| 0,5 | fwhmDeg | 3.617 → 1.035 | Planck |
| 0,5 | logAvStd | 0.3733 → 0.4053 | Planck |
| 0,5 | darkFraction | 0.7517 → 0.9376 | Planck |
| 0,5 | medianAv | 1.87 → 2.981 | Planck |
| 0,5 | counts2 | 868 → 65938 | Gaia counts |
| 0,-5 | darkFraction | 0.8718 → 0.7112 | Planck |
| 0,-5 | sb | 0.7579 → 1.247 | Gaia |
| 0,-5 | halpha | 0.5812 → 0.7894 | Finkbeiner |
| 0,-5 | fwhmDeg | 3.623 → 1.294 | Planck |
| 0,-5 | counts2 | 925.3 → 135266 | Gaia counts |
| 0,0 | bOverR | 0.2063 → 0.2361 | Gaia |
| 0,0 | fwhmDeg | 3.909 → 1.043 | Planck |
| 0,0 | logAvStd | 0.2476 → 0.4057 | Planck |
| 0,0 | medianAv | 4.525 → 5.056 | Planck |
| 0,0 | counts2 | 396.7 → 15756 | Gaia counts |
| 30,0 | sb | 1.043 → 0.4319 | Gaia |
| 30,0 | bOverR | 0.3535 → 0.2689 | Gaia |
| 30,0 | halpha | 0.391 → 0.2923 | Finkbeiner |
| 30,0 | logAvStd | 0.3901 → 0.3948 | Planck |
| 30,0 | darkFraction | 0.8769 → 0.9976 | Planck |
| 90,0 | sb | 0.1687 → 0.4093 | Gaia |
| 90,0 | bOverR | 0.5291 → 0.4502 | Gaia |
| 90,0 | halpha | 0.03284 → 1.433 | Finkbeiner |
| 90,0 | logAvStd | 0.2824 → 0.2815 | Planck |
| 90,0 | medianAv | 6.925 → 6.032 | Planck |
| 180,0 | sb | 0.09051 → 0.2446 | Gaia |
| 180,0 | bOverR | 0.5428 → 0.4604 | Gaia |
| 180,0 | halpha | 0.0167 → 0.3029 | Finkbeiner |
| 180,0 | fwhmDeg | 23.12 → 9.881 | Planck |
| 180,0 | medianAv | 2.325 → 2.963 | Planck |
| 270,0 | fwhmDeg | 5.73 → 5.469 | Planck |
| 270,0 | sb | 0.2297 → 0.332 | Gaia |
| 270,0 | halpha | 0.04645 → 2.08 | Finkbeiner |
| 270,0 | medianAv | 4.131 → 4.631 | Planck |
| 330,0 | sb | 0.4208 → 0.6484 | Gaia |
| 330,0 | bOverR | 0.3183 → 0.3191 | Gaia |
| 330,0 | halpha | 0.1867 → 0.8574 | Finkbeiner |
| 330,0 | fwhmDeg | 6.769 → 0.782 | Planck |
| 330,0 | medianAv | 7.533 → 5.043 | Planck |
| 330,0 | counts2 | 26.7 → 16894 | Gaia counts |
