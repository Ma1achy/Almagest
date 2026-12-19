// Nebular emission inside vt_emit3 (owner: phys/nebular-lines; the body comes
// from neb-fields.wgsl). VolumeSampler v1 calls neb_emit3(neb, hii) with
// neb = VtPhys.neb = (j_rec H II smooth, j_rec DIG, x_ion, TOTAL 12+log O/H,
// gas + dust; gas phase via comp_sample) per world unit^3 and hii = the
// system's row VT_SYS_NEB = (log U, age yr) of the smooth H II remainder, then
// of the DIG. Returns emissivity per frame band per world unit^3. H II and DIG
// light stay in the stellar grid's packets until octree S3 (BRICKS.md section
// 10), so this returns 0 until then; S3 swaps in the body, keeping the signature.
fn neb_emit3(neb: vec4f, hii: vec4f) -> vec3f {
  return vec3f(0.0);
}
