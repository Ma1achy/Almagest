// #import ./found.wgsl
// #import ./shore/surf.wgsl
// #import ./shore/near.wgsl
// source: OURS, a ray that looks for the surf goes in stretches and begins afresh where it stands after each, so that it meets the same water whether or not it had to wait between them
var<private> stoodM: f32;
var<private> stoodLooks: u32;
var<private> stretchLooks: u32;
var<private> stoodWaits: bool;

fn water_waits(flatM: f32, spread: f32) -> array<vec4f, 2> {
  return array<vec4f, 2>(
    vec4f(flatM + stoodM, 0.0, bitcast<f32>(pack2x16float(vec2f(spread, 0.0))), 0.0),
    vec4f(bitcast<f32>(pack2x16float(mistFacing.xy)), bitcast<f32>(pack2x16float(vec2f(mistFacing.z, mistAtM))), bitcast<f32>(pack2x16float(vec2f(mistClear, mistLight))),
      bitcast<f32>(pack2x16float(vec2f(f32(stretchLooks), WATER_WAITS + f32(stoodLooks))))));
}

fn water_stretch(second: vec4f) -> u32 { return u32(unpack2x16float(bitcast<u32>(second.w)).x); }

fn water_stands(rows: array<vec4f, 2>, flatM: f32) {
  let second = rows[1];
  let far = unpack2x16float(bitcast<u32>(second.y));
  let mist = unpack2x16float(bitcast<u32>(second.z));
  stoodM = rows[0].x - flatM;
  stretchLooks = water_stretch(second);
  stoodLooks = u32(unpack2x16float(bitcast<u32>(second.w)).y - WATER_WAITS);
  stoodWaits = false;
  shore_forgets();
  mistFacing = vec3f(unpack2x16float(bitcast<u32>(second.x)), far.x);
  mistAtM = far.y;
  mistClear = mist.x;
  mistLight = mist.y;
}
