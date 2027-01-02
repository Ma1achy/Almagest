// source: rust/src/clouds/column.rs one_sheet, 3c932d5bbe. Heights in km.
fn one_sheet(veil: f32, lid: f32, over: f32) -> vec2f {
  let apart = sm(0.6, 2.0, abs(veil - lid));
  let keep = mix(1.0, sm(0.2, 0.7, 2.0 * abs(over - 0.5)), apart);
  let top = mix(veil, lid, mix(over, sm(0.4, 0.6, over), apart));
  return vec2f(top, keep);
}

// source: geometric optics, optical depth = 3 W / (2 rho r), W in kg/m2, rho in kg/m3.
fn held_water(base_km: f32, top_km: f32, extinction_per_km: f32, radius_m: f32) -> f32 {
  return max(extinction_per_km, 0.0) * max(top_km - base_km, 0.0) / (1.5 / (1000.0 * radius_m));
}

// source: ESTIMATE, rust/src/clouds/column.rs cc31118a0c, 0 to 20% of column vapour condensed. Tropical storms hold about 5 of 50 kg/m2, Martian ice belt 1 to 3 of 15 g/m2.
fn hold_water(c: ptr<function, array<f32, 24>>, vapour_kg_m2: f32, surface_k: f32) {
  let ice_m = 40e-6;
  let low_m = mix(ice_m, 8e-6, sm(240.0, 254.0, surface_k));
  let held = held_water((*c)[0], (*c)[1], (*c)[2], low_m)
           + held_water((*c)[3], (*c)[4], (*c)[5], low_m)
           + held_water((*c)[12], (*c)[13], (*c)[14], low_m)
           + held_water((*c)[6], (*c)[7], (*c)[8], ice_m);
  let share = min(1.0, 0.2 * max(vapour_kg_m2, 0.0) / max(held, 1e-20));
  (*c)[2] *= share;
  (*c)[5] *= share;
  (*c)[14] *= share;
  (*c)[8] *= share;
}

// source: rust/src/door/storm_request.rs, cyclone core, heights in km, wind in m/s, upwind height in km.
struct Cyclone {
  deep: f32, top: f32, base: f32, heap: f32,
  ice: f32, ice_top: f32, ice_thick: f32, rain: f32,
  low: f32, low_top: f32, suppression: f32, shallow_loss: f32,
  wind: vec2f, upwind: vec2f,
}
var<private> storm: Cyclone;
