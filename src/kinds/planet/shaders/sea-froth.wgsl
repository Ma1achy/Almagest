// The old sea's foam pages on the chip: foam.rs `Foam::step` of the core (sea-maker/core). Of each cell the fold when its water broke, and the seconds since; kept in full numbers, and handed on
// as two halves that a texture of half numbers holds: fold, age, what the first half left over.
// #import ./sea-common.wgsl
// #import ./sea-read.wgsl
struct Step { dt: f32, first: f32, sg: f32, cells: f32, page: vec4f }   // s since the last step; 1: nothing is remembered; rms fold; cells along a side; of the page its middle and half its side, m, and its number
@group(2) @binding(0) var<storage, read_write> kept: array<vec2f>;
@group(2) @binding(1) var<storage, read_write> given: array<vec2u>;
@group(2) @binding(2) var<uniform> step_: Step;
const FOAM_LOSS = 0.080;   // fold lost a second, in rms folds
@compute @workgroup_size(8, 8) fn grow(@builtin(global_invocation_id) id: vec3u) {
  let n = u32(step_.cells); let l = step_.page; let cell = 2.0 * l.z / step_.cells; let x = l.xy - l.z + (vec2f(id.xy) + 0.5) * cell; let fp = max(cell, 0.5);
  let s = slopes(x, fp, fp, vec2f(1.0, 0.0), true); let fold = -((1.0 + s.st.x) * (1.0 + s.st.y) - s.st.z * s.st.z); let at = (u32(l.w) * n + id.y) * n + id.x; let was = kept[at];
  var held = -9.0; if (step_.first < 0.5) { held = was.x - step_.dt * FOAM_LOSS * step_.sg; }
  let now_ = select(vec2f(held, was.y + step_.dt), vec2f(fold, 0.0), fold > held); kept[at] = now_;
  let word = pack2x16float(now_); given[at] = vec2u(word, pack2x16float(vec2f(now_.x - unpack2x16float(word).x, 0.0)));
}
