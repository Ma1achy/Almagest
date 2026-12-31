import { broken } from '../../../../core/result';
import { reachableShader } from '../../matter/surface/reachable';
import { groundSkyCode } from '../../matter/surface/shader';

const BLOCKED = '{ return 0.0; }', STORE_LINE = 'textureStore(groundSkyOut, pixel, vec4u(known, 0u, 0u));';
export function shadeTold(text: string): string {
  if (text.includes('shadedBy')) return text;
  const at = text.indexOf('fn pageShadow('), end = text.indexOf('\n}\n', at), law = text.slice(at, end);
  if (at < 0 || law.split(BLOCKED).length !== 3) broken('Name the two places where pageShadow ends a ray in the ground');
  return text.slice(0, at) + 'var<private> shadedBy: u32 = NO_ROW;\n' + law.replaceAll(BLOCKED, '{ shadedBy = page; return 0.0; }') + text.slice(end);
}

export function shadedByCode(): string {
  const code = shadeTold(groundSkyCode());
  if (code.split(STORE_LINE).length !== 2) broken('Name the line where the sky of the ground is written');
  return reachableShader(code.replace(STORE_LINE, 'shades[pixel.y * size.x + pixel.x] = shadedBy;')
    + '\n@group(0) @binding(15) var<storage, read_write> shades: array<u32>;', ['groundSky']);
}
