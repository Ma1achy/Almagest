// #import ./packed-light.wgsl

// light-planes-float.wgsl for live frames: each pixel is one packed word.
@group(0) @binding(1) var<storage, read_write> scene: array<u32>;
@group(0) @binding(2) var<storage, read_write> result: array<u32>;

fn sceneAt(i: u32) -> vec4f { return vec4f(unpack_light(scene[i]),0); }
fn setScene(i: u32, v: vec4f) { scene[i] = pack_light(v.xyz); }
fn resultAt(i: u32) -> vec3f { return unpack_light(result[i]); }
fn setResult(i: u32, rgb: vec3f, source: u32) { result[i] = pack_light(rgb); }
fn setCell(i: u32, rgb: vec3f) { result[i] = pack_light(rgb); }
fn setWing(i: u32, rgb: vec3f) {
  result[4u*i] = bitcast<u32>(rgb.x);
  result[4u*i+1u] = bitcast<u32>(rgb.y);
  result[4u*i+2u] = bitcast<u32>(rgb.z);
}
