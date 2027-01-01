// the land about a pixel, two words of ground/sky.wgsl: the shares of its eight soils, or its paint
var<private> landHere: vec2u;
fn landSent(own: vec3f) -> vec3f {
  if (all(landHere == vec2u(0u))) { return own; }
  // #place sent
}
