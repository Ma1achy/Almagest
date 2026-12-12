# Camera display stage

The display pass consumes exposed relative linear Rec.709 RGB with D65 white.
Today this is a false-colour assignment of the three weighted filter channels.
The linear taps retain their existing units. The camera audit found that their
reference pixel varies with framing, so treating those three values as absolute
XYZ would give spurious luminances. The adapter for a future XYZ producer
accepts equal-energy white and uses Bradford E → D65 followed by the inverse
Rec.709 normalised primary matrix. Apply physical exposure before the OT.
[CSS Color 4 matrices and adaptation](https://www.w3.org/TR/css-color-4/#color-conversion-code)
also give the Rec.709 Y row used in the meter and astronomical stretch.

An absent tone override follows the resolved instrument. The ideal camera
uses ACES 2 and the existing survey devices retain their asinh gain and Q.
Explicit saved `filmic_aces` and `lupton_asinh` selections still work.
The generated default currently selects HST bands. On the next upstream
regeneration make the tone override optional and omit the default Lupton
override. The survey path fits chroma at constant luminance before the SDR
endpoint to avoid a dark hole around a blue star. Exact survey recipes and
saturation repair belong to S6.

## ACES 2 source and distribution

Checked the [Academy reference](https://github.com/aces-aswf/aces-core/blob/069b0bc3e1f6c62820f19fdae2fecec3f4fc0f80/lib/Lib.Academy.OutputTransform.ctl)
and [Apache 2.0 licence](https://github.com/aces-aswf/aces-core/blob/069b0bc3e1f6c62820f19fdae2fecec3f4fc0f80/LICENSE)
before baking. Sections 2 and 4 allow redistribution with the licence,
attribution and change notices. The build includes these and the
[OpenColorIO BSD licence](https://github.com/AcademySoftwareFoundation/OpenColorIO/blob/v2.6.0/LICENSE)
under `aces/`.

The bake uses the ASWF OpenColorIO 2.6 implementation of the Academy
forward operation. Rec.709 is adapted to AP1 and converted to AP0. The
transform maps into JMh, applies the tone scale and chroma compression,
compresses to the target gamut, then converts back to the target primaries.
The two SDR cubes include IEC 61966-2-1 encoding, once, after gamut mapping.
Display P3 has its own limiting gamut. Both use 100 cd/m² mastering white.

For a unit input cube, 65³ uniform samples in square-root coordinates
concentrate nodes near black. Each cell's low corner stores a flag in alpha
if trilinear interpolation misses half of the 0.001 code budget at any edge,
face or volume midpoint. In flagged cells and above unity the GPU evaluates
the same transform directly using OCIO's cusp and reach tables. On the
neutral axis the [tone scale](https://github.com/aces-aswf/aces-core/blob/main/lib/Lib.Academy.Tonescale.ctl)
suffices. This avoids hue indeterminacy and quantisation ripples in the
slope. Sampling bounds are empirical.

## Reproduction

From photoreal, run `uv run tools/bake-aces.py` to regenerate both assets.
Use `uv run tools/bake-aces.py --fixtures DIR` to write CPU reference vectors
to an existing scratch directory. Under the project's golden.gpu_lock run
`node tools/check-aces.mjs DIR`. The test dispatches production WGSL and
sampler bindings on Chrome WebGPU. For each gamut it measures maximum
absolute code error over 4096 uniform RGB triples, another 4096 scaled
by log-uniform exposures from −15 to +10 stops, and 4096 neutral values
on that same interval. It checks for decreases and counts descending
crossings of half the mid-grey log slope using a centred 64-sample
difference. It measures D65 CIELAB a* and b* after adapting equal-energy
XYZ near middle grey. Unit tests check both transfer directions on a
16-bit ramp and the sRGB breakpoints.
