// Nebular emission inside vt_emit3 (owner: phys/nebular-lines). VolumeSampler v1
// calls neb_emit3(x, fp) with x.neb = (j_rec H II smooth, j_rec DIG, x_ion,
// 12+log O/H) per world unit^3 and expects emissivity per frame band per
// world unit^3. H II and DIG light stay in the stellar grid's packets until
// octree S3 (BRICKS.md section 10), so this returns 0 until then; S3 replaces
// the body with the Case B line-to-filter taps, keeping the signature.
fn neb_emit3(x: VtPhys, fp: f32) -> vec3f {
  return vec3f(0.0);
}
