// source: Gortler et al. (1996), The Lumigraph, pull and push: each square of the picture holds the mean of its rays and where they lie, four make the next wider one, and from the widest down each takes of its own as much as rays lie densely in it
const PULL_LEVELS = 6u;
const PULL_TILE = 16u;
const PULL_WORDS = 16u;
const PULL_KINDS = 3u;
// source: OURS, one square with a ray among nine without is no picture of the place, and nine of nine are; the widest has its say from three rays on, and before that what stood shows through
const PULL_SPARSE = 0.6;
const PULL_DENSE = 1.0;
const PULL_SAYS = 3.0;

struct Pulled { light: vec3f, through: vec3f, says: f32 }

fn pull_kind(layer: u32) -> u32 { return max(u32((layer & LAYER_OPAQUE) != 0u), 2u * u32((layer & LAYER_CROSSING) != 0u)); }
fn pull_size(level: u32) -> vec2u {
  let tiles = vec2u((resolve_cfg.width + PULL_TILE - 1u) / PULL_TILE, (resolve_cfg.height + PULL_TILE - 1u) / PULL_TILE);
  return (tiles + (1u << level) - 1u) >> vec2u(level);
}
fn pull_first(level: u32) -> u32 {
  var first = 0u;
  for (var l = 0u; l < level; l++) { let size = pull_size(l); first += size.x * size.y; }
  return first;
}
fn pull_word(first: u32, size: vec2u, cell: vec2u, kind: u32) -> u32 { return resolve_cfg.pullAt + PULL_WORDS * (PULL_KINDS * (first + cell.y * size.x + cell.x) + kind); }
fn pull_read(at: u32) -> f32 { return bitcast<f32>(atomicLoad(&left_out[at])); }
fn pull_read3(at: u32) -> vec3f { return vec3f(pull_read(at), pull_read(at + 1u), pull_read(at + 2u)); }

fn pull_soft(x: f32) -> f32 { let a = max(0.0, 1.0 - x * x); return a * a; }

// source: OURS, at a place of the picture what the squares of a level say, each weighed from where its rays lie, and below it what the wider ones say
fn pull_level(level: u32, first: u32, size: vec2u, px: vec2f, kind: u32) -> Pulled {
  let wide = f32(PULL_TILE << level);
  let middle = vec2i(floor(px / wide));
  let within = px / wide - vec2f(middle) - 0.5;
  var own = Pulled(vec3f(0.0), vec3f(0.0), 0.0);
  var dense = 0.0;
  var reach = 0.0;
  for (var i = 0; i < 9; i++) {
    let step = vec2i(i % 3 - 1, i / 3 - 1);
    let cell = middle + step;
    let even = res_spline(within.x - f32(step.x)) * res_spline(within.y - f32(step.y));
    if (any(cell < vec2i(0)) || any(cell >= vec2i(size))) { continue; }
    reach += even;
    let word = pull_word(first, size, vec2u(cell), kind);
    let rays = pull_read(word + 8u);
    if (rays <= 0.0) { continue; }
    dense += even;
    let off = (px - vec2f(pull_read(word + 6u), pull_read(word + 7u))) / wide;
    let w = pull_soft(off.x) * pull_soft(off.y);
    own.light += w * pull_read3(word);
    own.through += w * pull_read3(word + 3u);
    own.says += w;
  }
  let share = smoothstep(PULL_SPARSE, PULL_DENSE, dense / max(reach, 1e-3)) * smoothstep(0.0, 0.2, own.says);
  let each = share / max(own.says, 1e-6);
  return Pulled(own.light * each, own.through * each, share);
}

// source: OURS, the spline of what the next wider squares came to
fn pull_wider(level: u32, first: u32, size: vec2u, px: vec2f, kind: u32) -> Pulled {
  let at = px / f32(PULL_TILE << level);
  let middle = vec2i(floor(at));
  let within = at - vec2f(middle) - 0.5;
  var sum = Pulled(vec3f(0.0), vec3f(0.0), 0.0);
  for (var i = 0; i < 9; i++) {
    let step = vec2i(i % 3 - 1, i / 3 - 1);
    let cell = clamp(middle + step, vec2i(0), vec2i(size) - 1);
    let w = res_spline(within.x - f32(step.x)) * res_spline(within.y - f32(step.y));
    let word = pull_word(first, size, vec2u(cell), kind) + 9u;
    sum.light += w * pull_read3(word);
    sum.through += w * pull_read3(word + 3u);
    sum.says += w * pull_read(word + 6u);
  }
  return sum;
}

fn pull_at(level: u32, px: vec2f, kind: u32) -> Pulled {
  let first = pull_first(level);
  let size = pull_size(level);
  let own = pull_level(level, first, size, px, kind);
  if (level + 1u >= PULL_LEVELS) { return own; }
  let wider = pull_wider(level + 1u, first + size.x * size.y, pull_size(level + 1u), px, kind);
  let left = 1.0 - own.says;
  return Pulled(own.light + left * wider.light, own.through + left * wider.through, own.says + left * wider.says);
}
