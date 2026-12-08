# 0128. The odd image, and the ring clear of its host

Status: Proposed

## Context

A lens with a core has an odd, strongly demagnified image at its centre. A source near a cusp has three images close together. And at 1.0 of the host's effective radius (ADR 0126) a real-browser look at the Einstein-ring preset showed a thick saturated annulus fused with the host's stipple, with a darker interior; the quad's ring was a blob with a notch. The host's stars spread over the ring.

## Decision

With `lensAuto`:

- **Central image.** A fourth non-primary root, `lensCentral` (twin `lens_central`): Newton from the lens centre, kept when the lens equation holds to `LENS_CONV` and it is `LENS_SEP` from the primary image and the other roots. A deep-field dot gets a third side-image block for it (`SKY_LENS_SIDE` 2 → 3). Its true |μ| is about 0.01–0.1, which at surface-brightness conservation would draw nothing, so its keep probability has a floor, `LENS_CENTRAL_MIN` = 0.12: a faint copy, not an invisible one. Lensed drawings do not get it (their rows stay at four roots); at |μ| this small the drawing would be a speck. `lensRoot` index 3 names it.
- **Cusp.** Seeds near the primary image, turned ±0.35 and ±0.7 rad round the ring, were tried in `otherRoots` for the roots that cluster at a cusp. Over 15 sources near the quad's cusps they changed nothing (14 of 15 find three images or more, 11 of 15 every bright image, with and without), so they were removed; the existing four seeds already find the cusp images. `tests/unit/lens-central.test.ts` pins that against an f64 oracle.
- **Ring clear of its host.** `lensRingOverrides` (page only) also draws the host at 0.3 of its preset `re`, thins it to 900 stars, and draws the source at the schema's smallest size (0.05) with 2,500 dots in its arcs. The ring was set at 1.0 of the preset's `re`; see the amendment below. Headless renders (seed 7, paper): the ring preset went from a thick fused annulus to a ring round a small separate host; the quad from a blob with a notch to four bright blobs on a ring round a centre.

## Amendment: the ring radius on the page, and the quad's source

A real-browser look (Chrome, GPU backend, chalk, seed 7) showed the images of the quad and the cross crowded into one clump: at 1.0 of `re` the ring is 0.6–0.7 units, 50–60 px of 800 at 84 px per unit, and a quad's neighbouring images stood about 70 px apart, closer than a lensed drawing is wide. `lensRingOverrides` now draws every galaxy-scale lens preset at `RING_R_PAGE` = 1.3 units (110 px, 0.14 of the plate; never above the preset's own radius), which puts a quad's or a cross's four images about 0.15 of the plate apart. An f64 root probe at 1.3 with the quad's shear and ellipticity finds four bright roots at 80–90 px from the centre for source offsets up to 0.05 of θE. The quad also draws a smaller source (`QUAD_SRC_SIZE` 0.03) at 0.03 of θE, so each image is its own blob and the images do not merge into an arc. The giant arc keeps its preset's wide source (0.15 and its dots): a thin one drew two blobs, a wide one near the caustic smears into the pair of long arcs. Real-browser looks, seed 7, chalk: ring (a ring round a small host), double ring (two concentric rings), cross (four quasar images round the host), quad (four separate images), giant arc (two long arcs).

## Not done

A third image of a drawing at a cusp, and the ring's thickness: the ring is still about as wide as the source's lensed drawing (some 15–20 px of 800), not a hairline. The lens-ring page overrides are checked in a headless CPU render, not on a GPU render.
