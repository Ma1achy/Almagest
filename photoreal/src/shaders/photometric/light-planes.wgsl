// The telescope's input and output planes with full floats: readbacks,
// snapshots, film and frames of several filters.
// Whole pixels: one aligned load or store each.
@group(0) @binding(1) var<storage, read_write> scene: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> result: array<vec4f>;

fn sceneAt(i: u32) -> vec4f { return scene[i]; }
fn setScene(i: u32, v: vec4f) { scene[i] = v; }
fn resultAt(i: u32) -> vec3f { return result[i].xyz; }
// The last pass also hands on the scene's fourth channel, from pixel `source`.
fn setResult(i: u32, rgb: vec3f, source: u32) { result[i] = vec4f(rgb,scene[source].w); }
// A plane of the split blur between its passes: a sum of cells, never negative.
fn setCell(i: u32, rgb: vec3f) { result[i] = vec4f(rgb,0); }
// Its blurred counterpart, which may dip below zero.
fn setWing(i: u32, rgb: vec3f) { result[i] = vec4f(rgb,0); }
