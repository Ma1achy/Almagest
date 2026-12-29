// One pass of the light grid, as sweep.wgsl has it (cloud/sky-light, src/grid.rs `pass`), in a third of the room: numbers of 16 bits, the first light of one star as its even part and its part
// along the star's way, and a cell's source worked out where it is needed. `clear_next`: once a pass. `plane`: for each axis and sense (6), plane after plane; one call works the four directions that share them.
struct Block { n: vec3u, axis: u32, forward: u32, plane: u32, edge: u32, pad: u32, size: vec4f, star: vec4f }   // star: the way to it
@group(0) @binding(0) var<uniform> B: Block;
@group(0) @binding(1) var<storage, read> medium: array<vec2u>;            // 3 a cell: extinction, scattering, scattering times 3 g (scaled)
@group(0) @binding(2) var<storage, read> first: array<vec2u>;             // 2 a cell: light first scattered there, even part and part along the star's way
@group(0) @binding(3) var<storage, read> light: array<vec2u>;             // 4 a cell: mean light and its flow, last pass
@group(0) @binding(4) var<storage, read_write> next: array<u32>;          // 4 pairs a cell: this pass
@group(0) @binding(5) var<storage, read_write> line: array<vec4f>;        // 24 directions x 2 planes: light on its way
@group(0) @binding(6) var<storage, read> outside: array<vec4f>;           // 24 x height, then the ground's own light by column
const LO = 0.2958759; const HI = 0.9082483;
fn wide_(two: vec2u) -> vec4f { return vec4f(unpack2x16float(two.x), unpack2x16float(two.y)); }
fn even(of_: u32) -> vec4f { return (wide_(medium[3u * of_ + 1u]) * wide_(light[4u * of_]) + wide_(first[2u * of_])) / max(wide_(medium[3u * of_]), vec4f(1e-9)); }
@compute @workgroup_size(64) fn clear_next(@builtin(global_invocation_id) id: vec3u, @builtin(num_workgroups) groups: vec3u) { let o = id.y * groups.x * 64u + id.x; if (o < arrayLength(&next)) { next[o] = 0u; } }
@compute @workgroup_size(8, 8) fn plane(@builtin(global_invocation_id) id: vec3u) {
  let ax = B.axis; let a1 = (ax + 1u) % 3u; let a2 = (ax + 2u) % 3u; if (id.x >= B.n[a1] || id.y >= B.n[a2]) { return; }
  var i: vec3u; i[ax] = B.plane; i[a1] = id.x; i[a2] = id.y; let o = (i.z * B.n.y + i.y) * B.n.x + i.x; let across = B.edge * B.edge; let odd = B.plane & 1u; let start = select(B.plane + 1u == B.n[ax], B.plane == 0u, B.forward == 1u);
  let t0 = wide_(medium[3u * o]); let thick = max(t0, vec4f(1e-9)); let turn = wide_(medium[3u * o + 2u]); let along = wide_(first[2u * o + 1u]); let s0 = even(o); var part: array<vec4f, 3>; var slope: array<vec4f, 3>; var st = array<u32, 3>(1u, B.n.x, B.n.x * B.n.y);
  for (var a = 0u; a < 3u; a++) {
    part[a] = (turn * wide_(light[4u * o + 1u + a]) - along * B.star[a]) / thick;
    slope[a] = vec4f(0.0);
    if (i[a] > 0u && i[a] + 1u < B.n[a]) { // the smaller of the slopes on the two sides, none at a peak: no light is thrown past an edge of cloud
      let p = s0 - even(o - st[a]); let q = even(o + st[a]) - s0; let h = 0.5 * (p + q); slope[a] = select(vec4f(0.0), sign(h) * min(abs(h), 2.0 * min(abs(p), abs(q))), p * q > vec4f(0.0)); }
  }
  var sum: array<vec4f, 4>;
  for (var d = 0u; d < 4u; d++) {
    let s1 = (d & 1u) == 0u; let s2 = (d & 2u) == 0u; var v = vec3f(LO); v[ax] = select(-HI, HI, B.forward == 1u); v[a1] = select(-LO, LO, s1); v[a2] = select(-LO, LO, s2);
    let len = B.size[ax] / HI; let f1 = LO * len / B.size[a1]; let f2 = LO * len / B.size[a2]; let k = (ax * 2u + B.forward) * 4u + d; let base = (k * 2u + (1u - odd)) * across;
    var come = vec4f(0.0);
    for (var z = 0u; z < 4u; z++) {
      let w = select(f1, 1.0 - f1, (z & 1u) == 0u) * select(f2, 1.0 - f2, (z & 2u) == 0u);
      var c = vec3i(i); c[ax] -= select(-1, 1, B.forward == 1u); if ((z & 1u) == 1u) { c[a1] -= select(-1, 1, s1); } if ((z & 2u) == 2u) { c[a2] -= select(-1, 1, s2); }
      if (start || any(c < vec3i(0)) || any(c >= vec3i(B.n))) {
        if (c.z < 0) { let g = clamp(c, vec3i(0), vec3i(B.n) - 1); come += w * outside[24u * B.n.z + u32(g.y) * B.n.x + u32(g.x)]; }
        else { come += w * outside[k * B.n.z + u32(min(c.z, i32(B.n.z) - 1))]; }
      } else { come += w * line[base + u32(c[a2]) * B.edge + u32(c[a1])]; }
    }
    let t = t0 * len; let e = exp(-t); let thin = t < vec4f(0.02); let s = max(s0 + part[0] * v.x + part[1] * v.y + part[2] * v.z, vec4f(0.0));
    let tilt = v * len / B.size.xyz; let lean = clamp(slope[0] * tilt.x + slope[1] * tilt.y + slope[2] * tilt.z, -2.0 * s, 2.0 * s);
    let y = t * (1.0 - 0.5 * t); let gone = max(select(come * e + s * (1.0 - e) + lean * (0.5 * (1.0 + e) - (1.0 - e) / max(t, vec4f(1e-6))), come * (1.0 - y) + s * y + lean * t * t / 12.0, thin), vec4f(0.0));
    let mean = select(s + (come - gone) / max(t, vec4f(1e-6)), 0.5 * (come + gone), thin) / 24.0;
    line[(k * 2u + odd) * across + id.y * B.edge + id.x] = gone; sum[0] += mean; sum[1] += mean * v.x; sum[2] += mean * v.y; sum[3] += mean * v.z;
  }
  for (var a = 0u; a < 4u; a++) { let at = 8u * o + 2u * a; next[at] = pack2x16float(unpack2x16float(next[at]) + sum[a].xy); next[at + 1u] = pack2x16float(unpack2x16float(next[at + 1u]) + sum[a].zw); }
}
