// Reads of the atlas: bricks and the pages of nodes. Part of vt-sample.wgsl.
// ------------------------------------------------------------ bricks
// Every atlas read goes through these two (tests substitute CPU trilinear).
// i: 1 C1 (halo-only r16float).
fn vt_atlas(i: u32, uvw: vec3f) -> vec4f {
  return textureSampleLevel(t_c1, s_vt, uvw, 0.0);
}
fn vt_atlas_dims(i: u32) -> vec3u {
  return textureDimensions(t_c1);
}
// Texel coordinate of a local point in the brick named by `word`, whose box is `owner`'s.
fn vt_uvw(word: u32, owner: VtNode, pl: vec3f, dims: vec3u) -> vec3f {
  let slot = word & VT_SLOT_MASK;
  let sub = (word >> 20u) & 3u;
  let flat = (word & VT_FLAT) != 0u;
  let sd = dims / VT_STORED;
  let o = vec3u(slot % sd.x, (slot / sd.x) % sd.y, slot / (sd.x * sd.y)) * VT_STORED;
  let e = vt_edge(vt_node_level(owner));
  let u = clamp((pl - vec3f(owner.cell.xyz) * e) * (VT_INTERIOR / e), vec3f(0.0), vec3f(VT_INTERIOR));
  let z = select(u.z, 0.25 * u.z, flat) + f32(sub * VT_FLAT_STORED_Z);
  return (vec3f(o) + vec3f(1.0) + vec3f(u.xy, z)) / vec3f(dims);
}

// Nearest node at or above n that owns a resident dust brick (VT_NONE if none).
// A slot assigned but not resident is a content miss (gate 0).
fn vt_dust_owner(n0: u32) -> u32 {
  var n = n0;
  for (var i = 0; i < 24 && n != VT_NONE; i++) {
    let w = vt_nodes[n].dust;
    let slot = w & VT_SLOT_MASK;
    if (slot != VT_NO_SLOT) {
      if ((w & VT_RESIDENT) != 0u) { return n; }
      atomicAdd(&vt_stats.content_miss, 1u);
    }
    let up = vt_node_parent(vt_nodes[n]);
    n = select(up, VT_NONE, up == VT_NO_PARENT);
  }
  return VT_NONE;
}

fn vt_fetch_dust(n: u32, pl: vec3f) -> f32 {
  let o = vt_dust_owner(n);
  if (o == VT_NONE) { return 0.0; }
  return vt_read_page(vt_nodes[o], pl);
}

fn vt_read_page(node: VtNode, pl: vec3f) -> f32 {
  let uvw = vt_uvw(node.dust, node, pl, vt_atlas_dims(1u));
  // C1 is halo-only r16float (channel .x).
  return vt_atlas(1u, uvw).x * node.scale_dust;
}
