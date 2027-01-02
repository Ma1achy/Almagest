fn pull_write(at: u32, value: f32) { atomicStore(&left_out[at], bitcast<u32>(value)); }
fn pull_write3(at: u32, value: vec3f) { for (var c = 0u; c < 3u; c++) { pull_write(at + c, value[c]); } }
struct Square { light: vec3f, through: vec3f, at: vec2f, rays: f32 }
fn pull_keep(word: u32, sum: Square) {
  let each = 1.0 / max(sum.rays, 1.0);
  pull_write3(word, sum.light * each);
  pull_write3(word + 3u, sum.through * each);
  pull_write(word + 6u, sum.at.x * each);
  pull_write(word + 7u, sum.at.y * each);
  pull_write(word + 8u, sum.rays);
}



@compute @workgroup_size(8, 8, 1)
fn pullTiles(@builtin(global_invocation_id) gid: vec3u) {
  let size = pull_size(0u);
  let square = vec2u(gid.x, resolve_cfg.rowStart + gid.y);
  if (gid.y >= resolve_cfg.rowCount || any(square >= size)) { return; }
  var sums: array<Square, PULL_KINDS>;
  for (var i = 0u; i < PULL_TILE * PULL_TILE; i++) {
    let px = PULL_TILE * square + vec2u(i % PULL_TILE, i / PULL_TILE);
    if (px.x >= resolve_cfg.width || px.y >= resolve_cfg.height) { continue; }
    let idx = px.y * resolve_cfg.width + px.x;
    let ray = sparse_rad[idx];
    if ((ray.flags & FLAG_TRACED) == 0u || any(ray.radiance != ray.radiance)) { continue; }
    let kind = pull_kind(pic_layer(idx, resolve_cfg.hasSurfaceHits));
    sums[kind].light += ray.radiance * (1.0 - pic_kept(ray.samples, ray.flags));
    sums[kind].through += ray.transmission;
    sums[kind].at += vec2f(px) + 0.5;
    sums[kind].rays += 1.0;
  }
  for (var kind = 0u; kind < PULL_KINDS; kind++) { pull_keep(pull_word(0u, size, square, kind), sums[kind]); }
}

@compute @workgroup_size(8, 8, 1)
fn pullUp(@builtin(global_invocation_id) gid: vec3u) {
  let level = resolve_cfg.rowStart;
  let size = pull_size(level);
  if (any(gid.xy >= size)) { return; }
  let under = pull_size(level - 1u);
  let first = pull_first(level - 1u);
  for (var kind = 0u; kind < PULL_KINDS; kind++) {
    var sum: Square;
    for (var i = 0u; i < 4u; i++) {
      let cell = 2u * gid.xy + vec2u(i & 1u, i >> 1u);
      if (any(cell >= under)) { continue; }
      let word = pull_word(first, under, cell, kind);
      // source: OURS, each square speaks for its place alike, however many rays it has had, and the count of the squares with rays goes up
      let rays = min(pull_read(word + 8u), f32(1u << (2u * (level - 1u))));
      sum.light += rays * pull_read3(word);
      sum.through += rays * pull_read3(word + 3u);
      sum.at += rays * vec2f(pull_read(word + 6u), pull_read(word + 7u));
      sum.rays += rays;
    }
    pull_keep(pull_word(first + under.x * under.y, size, gid.xy, kind), sum);
  }
}

@compute @workgroup_size(8, 8, 1)
fn pushDown(@builtin(global_invocation_id) gid: vec3u) {
  let level = resolve_cfg.rowStart;
  let first = pull_first(level);
  let size = pull_size(level);
  if (any(gid.xy >= size)) { return; }
  for (var kind = 0u; kind < PULL_KINDS; kind++) {
    let word = pull_word(first, size, gid.xy, kind);
    var all = pull_at(level, (vec2f(gid.xy) + 0.5) * f32(PULL_TILE << level), kind);
    if (level + 1u == PULL_LEVELS) {
      let rays = pull_read(word + 8u);
      let says = smoothstep(0.0, PULL_SAYS, rays);
      let each = says * f32(rays > 0.0);
      all = Pulled(each * pull_read3(word), each * pull_read3(word + 3u), each);
    }
    pull_write3(word + 9u, all.light);
    pull_write3(word + 12u, all.through);
    pull_write(word + 15u, all.says);
  }
}
