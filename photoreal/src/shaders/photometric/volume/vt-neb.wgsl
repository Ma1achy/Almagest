// Factor the linear band sum in neb-fields.wgsl. The spectra reduction
// projects each donor through the active LUT before summing (including
// custom filters and the Case B tap). The gas map supplies unit-integral profiles,
// so these two spectra already include the absorbed photon budgets.
var<private> neb_hii: vec3f;
var<private> neb_dig: vec3f;
var<private> neb_hi: vec3f;   // 21 cm light per unit of VtMarchSample.neb.z (host.ts writeFrame)
fn neb_emit3(neb: vec4f) -> vec3f {
  return neb.x * neb_hii + neb.y * neb_dig;
}
