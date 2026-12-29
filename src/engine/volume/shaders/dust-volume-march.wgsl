// #import ../../points/shaders/splat-types.wgsl
// #import ./dust-volume-common.wgsl
// #import ./dust-knots.wgsl
// #import ./dust-volume-jitter.wgsl
// #import ./dust-volume-integrate.wgsl
// #import ./stellar-field.wgsl
// #import ./vt-sample.wgsl
// #import ./dust-reads.wgsl
// #flow-module

// Half-resolution front-to-back march. Dust, gas, scattered light and dust
// IR are read through the VolumeSampler (engine/volume/shaders/vt-sample.wgsl, group 1):
// the sparse brick tree's spans (vt_next skips empty nodes), the sampler's
// fields at a step-filtered footprint (vt_sample), named clouds as closed-
// form screens (vt_prims) and exact smooth columns over spans too thin to
// matter (vt_sheet_column), and their light from the eye's starlight
// table (engine/volume/shaders/starlight.wgsl). Unresolved starlight is the stellar field
// (stellar_emissivity) at the same samples, its disc modulation read from the
// face-on star map (t_star, stellar-source.wgsl); star-only gaps between
// dust spans take their own steps (star_gap).
// Per texel it writes eight depths: where the dust starts, where the
// cumulative V-band optical depth reaches k/7 of its total (k = 1..6) and
// where it ends, plus the total tau_V and the emission attenuated by the dust
// in front. Quantiles of the ray's own column keep tau(t) continuous in the
// total, so neighbouring pixels never switch between different depth
// profiles. The raster reads these to give every splat the dust
// transmittance at its own depth. Depths are axial (view z) relative to the
// rebased origin (u = t - shift, obs.screen_cfg.z), so they keep f32
// precision for a distant eye exactly as the raster's own axial offsets do.
// World points here are offsets from that origin, in scene axes: the eye is
// at (or, for a distant eye, projected onto) zero, and no galaxy coordinate
// passes through f32 (docs/nested-frames.md).
// #import ./march/bindings.wgsl
// #import ./march/ray.wgsl
// #import ./march/light.wgsl
// #import ./march/regions.wgsl
// #import ./march/stars.wgsl
// #import ./march/segments.wgsl
// #import ./march/state.wgsl
// #import ./march/whole.wgsl
// #import ./march/tiles.wgsl
// #import ./march/asks.wgsl
// #import ./march/subspans.wgsl
// #import ./march/classify.wgsl
// #import ./march/tail.wgsl
// #import ./march/starlit.wgsl
// #import ./march/dense.wgsl
// #import ./march/prim.wgsl
