// Fills the sheets of sunview.wgsl. Put after the text of the body trace, whose readers of the ground it uses; a pass of its own.
@group(1) @binding(1) var<uniform> sun_job: vec4u;   // the layer; 1: the ball has ground; its row; the first line of this piece of the sheet
@group(1) @binding(2) var sun_out: texture_storage_2d_array<rgba32float, write>;
const SUN_STEPS = 288u;

// A veil's depth on the line `o + way w` between w0 (nearer the sun) and w1, and where it begins and ends. A world with weather puts its own text
// in place of this line (withVeil in sunview.ts).
fn veil_on(body: u32, o: vec3f, way: vec3f, w0: f32, w1: f32) -> vec3f { return vec3f(0.0, w0, w1); }

fn sun_height(p: vec3f, level_width: f32) -> vec2f {   // height of the ground under p, and p's own over the sphere
  let r = length(p);
  let off = to_ground(p) / r - lands.bodies[ground].under;
  return vec2f(land_h(off, land_level(level_width / land_wider(r - lands.bodies[ground].radius), face_spot(off).front)), r - lands.bodies[ground].radius);
}

@compute @workgroup_size(8, 8)
fn sun_view_make(@builtin(global_invocation_id) id: vec3u) {
  let at = vec2u(id.x, id.y + sun_job.w);
  let layer = sun_job.x;
  let half = sun_sheets[layer].half;
  let row = u32(sun_sheets[layer].body);
  let uv = (vec2f(at) + 0.5) / SUN_CELLS * 2.0 - 1.0;
  let o = sun_sheets[layer].at + half * (sun_sheets[layer].right * uv.x + sun_sheets[layer].down * uv.y);
  let way = sun_sheets[layer].way;
  let cell = 2.0 * half / SUN_CELLS;
  let b = dot(o, way);
  let side = dot(o, o) - b * b;
  let R = pairs[row * u32(sqrt(f32(arrayLength(&pairs))) + 0.5) + row].w;
  let shell = select(0.0, air.top, has_air(row));
  let high = R + shell;
  var found = vec4f(-1e9, 0.0, 0.0, 0.0);
  if (high * high > side) { let h = sqrt(high * high - side); let v = veil_on(row, o, way, h - b, max(-h, select(-h, sqrt(max(R * R - side, 0.0)), side < R * R)) - b); found = vec4f(-1e9, v); }
  if (sun_job.y == 1u) {
    ground = sun_job.z;
    let top = R + lands.bodies[ground].top;
    let low = R + lands.bodies[ground].bottom;
    if (top * top > side) {
      let from_ = sqrt(top * top - side) - b;
      // Under the lowest ground there is ground for sure; a line that passes over it all leaves on the far side.
      let to = select(-sqrt(top * top - side) - b, sqrt(max(low * low - side, 0.0)) - b, low * low > side);
      var w = from_;
      var last = vec2f(w, 0.0);
      for (var i = 0u; i < SUN_STEPS; i++) {
        // A sun low in the sky throws the shadow of a ridge a hundred km. What stands that far off is read coarser and stepped wider, by its distance
        // from the sheet's own ground: one part in 30.
        let off = max(abs(w) - half, 0.0) * 0.033;
        let h = sun_height(o + way * w, max(cell, off * 0.5));
        let gap = h.y - h.x;
        if (gap <= 0.0) { found.x = select(w, mix(w, last.x, -gap / max(last.y - gap, 1e-9)), last.y > 0.0); break; }
        if (w <= to) { found.x = select(-1e9, to, low * low > side); break; }
        last = vec2f(w, gap);
        // A slope of 45 degrees met by a level line is the worst that is looked for; the last steps are longer, so that a grazing line ends.
        w = max(w - max(gap * select(0.7, 0.35, land_uneven()), max(cell * 0.5, off) * exp2(f32(max(i, 240u) - 240u) / 8.0)), to);
        if (i + 1u == SUN_STEPS) { found.x = select(-1e9, w, low * low > side); }
      }
    }
  }
  textureStore(sun_out, vec2i(at), i32(layer), found);
}
