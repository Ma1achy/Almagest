// Stellar layers share the dust levels’ xy spacing. Let z grow with radius
// instead of capping it at the gas scale height. This keeps the halo,
// peanut and thick disc above and below the absorbing slab.
fn dv_aspect(l: u32, stars: bool) -> f32 {
  // The inner four boxes resolve the thin sheet. Double the aspect on
  // each outer level to include polar rings and inclined tidal debris.
  let ratio = array<f32,6>(.5,.5,.5,.5,1.,2.);
  return ratio[min(l,5u)];
}
