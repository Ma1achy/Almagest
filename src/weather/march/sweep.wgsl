// One pass of the light grid (src/grid.rs: pass) in portable WGSL: storage buffers only, eight at most, no optional feature.
// `emit`: once a pass, every cell. `plane`: for each axis and sense (6), plane after plane; one call works the four directions that share them.
// Four bands in one vec4f. Cubic or flat cells; no solid cells here (hills are met by the eye march; the full rule is in the reference).
struct Block { n: vec3u, axis: u32, forward: u32, plane: u32, edge: u32, pad: u32, size: vec4f }
@group(0) @binding(0) var<uniform> B: Block;
@group(0) @binding(1) var<storage, read> medium: array<vec4f>;            // 3 a cell: extinction, scattering, scattering times 3 g (scaled)
@group(0) @binding(2) var<storage, read> first: array<vec4f>;             // 4 a cell: light first scattered there, even part and part along x, y, z
@group(0) @binding(3) var<storage, read_write> light: array<vec4f>;       // 4 a cell: mean light and its flow, last pass
@group(0) @binding(4) var<storage, read_write> source: array<vec4f>;      // 7 a cell: source over extinction (4), its lean along x, y, z (3)
@group(0) @binding(5) var<storage, read_write> line: array<vec4f>;        // 24 directions x 2 planes: light on its way
@group(0) @binding(6) var<storage, read_write> next: array<vec4f>;        // 4 a cell: this pass
@group(0) @binding(7) var<storage, read> outside: array<vec4f>;           // 24 x height, then the ground's own light by column
const LO = 0.2958759; const HI = 0.9082483;
fn cell(i: vec3u) -> u32 { return (i.z * B.n.y + i.y) * B.n.x + i.x; }
fn even(o: u32) -> vec4f { let t = max(medium[3 * o], vec4f(1e-9)); return (medium[3 * o + 1] * light[4 * o] + first[4 * o]) / t; }
@compute @workgroup_size(4, 4, 4) fn emit(@builtin(global_invocation_id) i: vec3u) {
  if (any(i >= B.n)) { return; }
  let o = cell(i); let t = max(medium[3 * o], vec4f(1e-9)); let s = even(o); source[7 * o] = s;
  for (var a = 0u; a < 3u; a++) { source[7 * o + 1 + a] = (medium[3 * o + 2] * light[4 * o + 1 + a] + first[4 * o + 1 + a]) / t; }
  var st = array<u32, 3>(1u, B.n.x, B.n.x * B.n.y);
  for (var a = 0u; a < 3u; a++) {
    var l = vec4f(0);
    if (i[a] > 0u && i[a] + 1u < B.n[a]) { // the smaller of the slopes on the two sides, none at a peak: no light is thrown past an edge of cloud
      let p = s - even(o - st[a]); let q = even(o + st[a]) - s; let h = 0.5 * (p + q); l = select(vec4f(0), sign(h) * min(abs(h), 2.0 * min(abs(p), abs(q))), p * q > vec4f(0)); }
    source[7 * o + 4 + a] = l;
  }
  for (var a = 0u; a < 4u; a++) { next[4 * o + a] = vec4f(0); }
}
@compute @workgroup_size(8, 8) fn plane(@builtin(global_invocation_id) id: vec3u) {
  let ax = B.axis; let a1 = (ax + 1u) % 3u; let a2 = (ax + 2u) % 3u; if (id.x >= B.n[a1] || id.y >= B.n[a2]) { return; }
  var i: vec3u; i[ax] = B.plane; i[a1] = id.x; i[a2] = id.y; let o = cell(i); let wide = B.edge * B.edge; let odd = B.plane & 1u; let start = select(B.plane + 1u == B.n[ax], B.plane == 0u, B.forward == 1u);
  let t0 = medium[3 * o]; var sum: array<vec4f, 4>;
  for (var d = 0u; d < 4u; d++) {
    let s1 = (d & 1u) == 0u; let s2 = (d & 2u) == 0u; var v = vec3f(LO); v[ax] = select(-HI, HI, B.forward == 1u); v[a1] = select(-LO, LO, s1); v[a2] = select(-LO, LO, s2);
    let len = B.size[ax] / HI; let f1 = LO * len / B.size[a1]; let f2 = LO * len / B.size[a2]; let q = (ax * 2u + B.forward) * 4u + d; let base = (q * 2u + (1u - odd)) * wide;
    var come = vec4f(0);
    for (var z = 0u; z < 4u; z++) {
      let w = select(f1, 1.0 - f1, (z & 1u) == 0u) * select(f2, 1.0 - f2, (z & 2u) == 0u);
      var p = vec3i(i); p[ax] -= select(-1, 1, B.forward == 1u); if ((z & 1u) == 1u) { p[a1] -= select(-1, 1, s1); } if ((z & 2u) == 2u) { p[a2] -= select(-1, 1, s2); }
      if (start || any(p < vec3i(0)) || any(p >= vec3i(B.n))) {
        if (p.z < 0) { let g = clamp(p, vec3i(0), vec3i(B.n) - 1); come += w * outside[24u * B.n.z + u32(g.y) * B.n.x + u32(g.x)]; }
        else { come += w * outside[q * B.n.z + u32(min(p.z, i32(B.n.z) - 1))]; }
      } else { come += w * line[base + u32(p[a2]) * B.edge + u32(p[a1])]; }
    }
    let t = t0 * len; let e = exp(-t); let thin = t < vec4f(0.02); let s = max(source[7 * o] + source[7 * o + 1] * v.x + source[7 * o + 2] * v.y + source[7 * o + 3] * v.z, vec4f(0));
    let tilt = v * len / B.size.xyz; let lean = clamp(source[7 * o + 4] * tilt.x + source[7 * o + 5] * tilt.y + source[7 * o + 6] * tilt.z, -2.0 * s, 2.0 * s);
    let y = t * (1.0 - 0.5 * t); let out = max(select(come * e + s * (1.0 - e) + lean * (0.5 * (1.0 + e) - (1.0 - e) / max(t, vec4f(1e-6))), come * (1.0 - y) + s * y + lean * t * t / 12.0, thin), vec4f(0));
    let mean = select(s + (come - out) / max(t, vec4f(1e-6)), 0.5 * (come + out), thin) / 24.0;
    line[(q * 2u + odd) * wide + id.y * B.edge + id.x] = out; sum[0] += mean; sum[1] += mean * v.x; sum[2] += mean * v.y; sum[3] += mean * v.z;
  }
  for (var a = 0u; a < 4u; a++) { next[4 * o + a] += sum[a]; }
}
