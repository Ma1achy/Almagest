// VolumeSampler v1 (BRICKS.md section 7.1, revision 3b). FROZEN after the
// first S1 commit: signatures and VtRay/VtSpan/VtPhys/VtPrimHits change
// only with every consumer agent's sign-off and a twin update in the same
// commit (engine/volume/sample-twin.ts). Internals may change freely.
//
// Every volumetric quantity is read through these functions: the march,
// every readback, lighting fills and (through the twin) CPU taps and tests.
// Host: bind group 1 as engine/volume/bindings.ts VT_BINDINGS (vt-traverse.wgsl
// declares it). The host must not declare u_dust_field, dust_tile or
// dust_shear: the sampler owns GAMER per system.
//
// Origin: world points are offsets from the camera origin (cameraFrame's
// origin; engine/volume/host.ts setOrigin). vt_dir_to_local of a point is its offset
// in the system's axes, small near the camera and precise there; vt_to_local
// adds the origin's own f32 position. Noise and brick texels take the
// offset, smooth fields (maps, heights, halo) the position.
// Units: camera-relative world coordinates in; VtPhys densities per world
// unit (kappa: tau_V per world unit; neb.xy: normalized H II and DIG profiles per
// world unit^3, multiplied by the projected catalogue sums in neb_emit3).
// #import ./dust-field.wgsl
// #import ./vt-traverse.wgsl
// #import ./vt-neb.wgsl
// #import ./dust-ir.wgsl
// #import ./sample/types.wgsl
// #import ./sample/system.wgsl
// #import ./sample/gas.wgsl
// #import ./sample/bricks.wgsl
// #import ./sample/halo.wgsl
// #import ./sample/cursor.wgsl
// #import ./sample/screens.wgsl
// #import ./sample/glow.wgsl
// #import ./sample/dense.wgsl
// #import ./sample/sample.wgsl
// #import ./sample/columns.wgsl
// #import ./sample/bounds.wgsl
