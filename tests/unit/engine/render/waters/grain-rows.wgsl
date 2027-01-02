@group(0) @binding(7) var<storage, read> grainRows: array<vec4f>;
fn grain_row(x: i32, y: i32, z: i32) -> vec4f { let n = i32(GRAIN_TEXELS); return grainRows[((z & (n - 1)) * n + (y & (n - 1))) * n + (x & (n - 1))]; }
fn shore_grain(p: vec3f) -> vec4f {
  let q = p * (GRAIN_TEXELS / GRAIN_CELLS);
  let low = floor(q);
  let f = q - low;
  let c = vec3i(low);
  var sum = vec4f(0.0);
  for (var i = 0; i < 8; i++) {
    let x = i & 1;
    let y = (i >> 1u) & 1;
    let z = i >> 2u;
    sum += select(1.0 - f.x, f.x, x == 1) * select(1.0 - f.y, f.y, y == 1) * select(1.0 - f.z, f.z, z == 1) * grain_row(c.x + x, c.y + y, c.z + z);
  }
  return sum;
}
