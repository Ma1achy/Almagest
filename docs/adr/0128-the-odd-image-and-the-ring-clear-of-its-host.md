# 0128. The odd image, and the ring clear of its host

Status: Proposed

## Context

A lens with a core has an odd, strongly demagnified image at its centre. A source near a cusp has three images close together. And at 1.0 of the host's effective radius (ADR 0126) a real-browser look at the Einstein-ring preset showed a thick saturated annulus fused with the host's stipple, with a darker interior; the quad's ring was a blob with a notch. The host's stars spread over the ring.

## Decision

With `lensAuto`:

- **Central image.** A fourth non-primary root, `lensCentral` (twin `lens_central`): Newton from the lens centre, kept when the lens equation holds to `LENS_CONV` and it is `LENS_SEP` from the primary image and the other roots. A deep-field dot gets a third side-image block for it (`SKY_LENS_SIDE` 2 → 3). Its true |μ| is about 0.01–0.1, which at surface-brightness conservation would draw nothing, so its keep probability has a floor, `LENS_CENTRAL_MIN` = 0.12: a faint copy, not an invisible one. Lensed drawings do not get it (their rows stay at four roots); at |μ| this small the drawing would be a speck. `lensRoot` index 3 names it.
- **Cusp.** Seeds near the primary image, turned ±0.35 and ±0.7 rad round the ring, were tried in `otherRoots` for the roots that cluster at a cusp. Over 15 sources near the quad's cusps they changed nothing (14 of 15 find three images or more, 11 of 15 every bright image, with and without), so they were removed; the existing four seeds already find the cusp images. `tests/unit/lens-central.test.ts` pins that against an f64 oracle.
- **Ring clear of its host.** `lensRingOverrides` (page only) also draws the host at 0.3 of its preset `re`, thins it to 900 stars, and draws the source at the schema's smallest size (0.05) with 2,500 dots in its arcs. The ring stays at 1.0 of the preset's `re`, so it now lies outside a compact host. Headless renders (seed 7, paper): the ring preset went from a thick fused annulus to a ring round a small separate host; the quad from a blob with a notch to four bright blobs on a ring round a centre.

## Not done

A third image of a drawing at a cusp, and the ring's thickness: the ring is still about as wide as the source's lensed drawing (some 15–20 px of 800), not a hairline. The lens-ring page overrides are checked in a headless CPU render, not on a GPU render.
