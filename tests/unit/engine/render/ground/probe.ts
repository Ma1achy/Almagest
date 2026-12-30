import soil from '../../../../../src/engine/render/matter/surface/soil.wgsl?raw';
import { materialFrame } from '../../../../../src/kinds/land/planet/land/page/material';
import { surfaceGeometryCode } from '../../../../../src/engine/render/matter/surface/shader';
import { reachableShader } from '../../../../../src/engine/render/matter/surface/reachable';

export function probeGeometry(setup: string, family: string) {
  const shader = surfaceGeometryCode(materialFrame(), 'stones', family)
    .replace('@fragment fn groundGeometry(vertex: SurfaceVertex)', 'fn groundGeometry(vertex: SurfaceVertex, givenM: f32)')
    .replace('let fp = groundPixelSizeM(p, face.normal);', 'let fp = givenM;')
    .replaceAll('discard;', 'return GroundGeometry();');
  return reachableShader(shader + '\n' + soil.slice(soil.indexOf('fn nodeIndex(')) + setup.slice(setup.indexOf('@group'), setup.indexOf('let s = sampleGround(')) + `
    let hit = groundGeometry(p, pixel);
    let o = 3u * (id.y * u32(size.x) + id.x);
    result[o] = vec4f(vec4u(hit.identity));
    result[o+1u] = bitcast<vec4f>(hit.shape);
    result[o+2u] = vec4f(contactPoint.stoneM);
  }`);
}
