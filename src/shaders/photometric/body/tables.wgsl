// Tables of the trace's parts, in further layers of the texture that holds the heat of spheres (src/photometric/body/tables.ts): texel `i` of a run that begins at layer `first`.
fn table_texel(first: u32, i: u32) -> vec4f {
  let in_layer = i % 2701u;   // 73 x 37
  return textureLoad(ball_warm, vec2u(in_layer % 73u, in_layer / 73u), first + i / 2701u, 0);
}
