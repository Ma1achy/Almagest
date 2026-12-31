import { flat as code } from '../../engine/render/debug-picture/code';
import { broken } from '../../core/result';

export function fragmentShader() {
  let taps = 0;
  const source = code.replace(/struct (Solid|Sign|Glyph) \{/g, '$&\n  @location(4) @interpolate(flat) origin: vec4u,')
    .replace('return Solid(', 'return Solid(vec4u(i, bitcast<vec3u>(v.high)), ')
    .replace('return Sign(', 'return Sign(vec4u(n, bitcast<vec3u>(m.point.high)), ')
    .replace('return Glyph(', 'return Glyph(vec4u(n, bitcast<vec3u>(g.point.high)), ')
    .replace(/return unpack4x8unorm\(([gs])\.colour\);/g, (match, point) => {
      taps++;
      return 'remember(' + point + '.pos, ' + point + '.origin, ' + point + '.colour);\n  ' + match;
    });
  if (taps !== 3) broken('Trace each of the three fragment entries of the flat pass');
  return source + `
struct Trace {
  count: atomic<u32>,
  records: array<vec4u>,
}
@group(1) @binding(0) var<storage, read_write> trace: Trace;
struct Focus { pixel: vec4u, }
@group(1) @binding(1) var<uniform> focus: Focus;

fn remember(pos: vec4f, origin: vec4u, colour: u32) {
  if (u32(pos.x) != focus.pixel.x || u32(pos.y) != focus.pixel.y) { return; }
  let i = 2u * atomicAdd(&trace.count, 1u);
  if (i + 1u < arrayLength(&trace.records)) {
    trace.records[i] = vec4u(focus.pixel.z, colour, bitcast<u32>(pos.z), bitcast<u32>(pos.w));
    trace.records[i + 1u] = origin;
  }
}
`;
}
