struct Gas { size: vec2u, cell: u32, across: u32 }
@group(0) @binding(0) var<uniform> gas: Gas;
@group(0) @binding(1) var<storage, read> kept: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> cells: array<vec4f>;

@compute @workgroup_size(8, 8)
fn gasCells(@builtin(global_invocation_id) id: vec3u) {
  let first = gas.cell * id.xy;
  if (any(first >= gas.size)) { return; }
  let past = min(first + gas.cell, gas.size);
  var light = vec3f(0.0);
  var through = 0.0;
  var struck = 0.0;
  for (var y = first.y; y < past.y; y++) {
    for (var x = first.x; x < past.x; x++) {
      let row = 4u * (y * gas.size.x + x);
      let there = kept[row].x > 0.0;
      light += kept[row + 1u].rgb;
      through += select(1.0, kept[row + 3u].w, there);
      struck += f32(there);
    }
  }
  let span = vec2f(past - first);
  let all = span.x * span.y;
  cells[id.y * gas.across + id.x] = vec4f(light / all, select(-1.0, through / all, struck > 0.0));
}
