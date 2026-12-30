// source: engine/render/picture/screen.wgsl fullscreen present layout for developed sRGB storage buffers
struct PresentDims {
  width: u32,
  height: u32,
  pad0: u32,
  pad1: u32,
}

@group(0) @binding(0) var<uniform> dims: PresentDims;
@group(0) @binding(1) var<storage, read> screen: array<vec4f>;

@vertex fn vs_present(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let x = f32((index << 1u) & 2u) * 2.0 - 1.0;
  let y = 1.0 - f32(index & 2u) * 2.0;
  return vec4f(x, y, 0.0, 1.0);
}

@fragment fn fs_present(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let x = min(u32(pos.x), dims.width - 1u);
  let y = min(u32(pos.y), dims.height - 1u);
  let idx = y * dims.width + x;
  return vec4f(screen[idx].rgb, 1.0);
}
