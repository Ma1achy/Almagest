import transect from './transect.wgsl?raw';
import { solarTemperatureK } from '../../../core/physics/constants';
import { substance } from '../../../core/physics/matter/substances';
import { KINDS } from '../../simulate/matter/kinds';
import { materialHash, seen, wave3 } from '../../simulate/matter/laws';
import { matterCode } from './compose';
import type { Panel } from './panels.dev';
import { MatterTable } from './table';

function catchmentSeed(row: Panel['row']): number {
  const s = 'parent' in row && row.parent ? (row.parent as Panel['row']) : row;
  const h = materialHash(
    (s.sub[0] | 0) ^ ((row.film | 0) * 131),
    (s.sub[1] ^ s.sub[2] ^ Math.round(row.filmUm)) | 0,
    ((s.family * 31) + Math.round(s.rough * 1000) + Math.round(s.piece.length * 10000)) | 0,
    row.seed,
  );
  return 1 + (h % 65535);
}

function transectOrigin(fp: number, seed: number, wall: boolean): readonly [number, number, number, number] {
  let originM = 0;
  const g: [number, number, number] = [0, 0, 0];
  for (let i = 0, l = 256; i < 5; i++, l *= 0.3) {
    const steep = 0.1 * l ** -0.2;
    const f = seen(l, fp);
    if (f > 0) originM += wave3([i * 17.3, i * 17.3, i * 17.3], seed + i)[3] * l * steep * f;
    const fs = seen(l, 1);
    if (fs > 0) {
      const w = wave3([i * 17.3, i * 17.3, i * 17.3], seed + i);
      for (let k = 0; k < 3; k++) g[k]! += w[k]! * steep * fs;
    }
  }
  const n: readonly [number, number, number] = wall ? [0, -1, 0] : [0, 0, 1];
  const ng = g[0] * n[0] + g[1] * n[1] + g[2] * n[2];
  return [originM, n[0] * ng - g[0], n[1] * ng - g[1], n[2] * ng - g[2]];
}

// source: cloud/engine-materials tools/kinds/matter-sheets.ts, spectral samples, camera, sun, sky and display curve
export const EYE = { channels: [[[.61, 1]], [[.55, 1]], [[.465, 1]]] as [number, number][][], z: 0 };
const BINDS = `@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read> given: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;`;
export function draw(panels: readonly Panel[], P: number, countHashes = false) {
  const table = new MatterTable(), given = new Float32Array(24 * panels.length);
  const ground = table.add(KINDS.shingle());
  panels.forEach((p, i) => {
    const tSeed = p.terrain ? catchmentSeed(p.row) : p.row.seed;
    const origin = p.terrain ? transectOrigin(p.widthM / P, tSeed, p.wall) : [0, 0, 0, 0] as const;
    given.set([
      table.add(p.row), p.widthM, +p.wall, p.age,
      p.edge ?? 0, p.wet ?? (p.terrain ? -1 : 0), +!!p.soft, ground,
      p.at?.[0] ?? 0, p.at?.[1] ?? 0, p.deposit ? substance(p.deposit) + 1 : 0, p.kelvin ?? 0,
      p.eyeHeightM ?? 0, +(p.eyeHeightM !== undefined),
      p.terrain ? tSeed : 0, +!!p.highSun, ...(p.waterReturn ? [...p.waterReturn, 1] : [0, 0, 0, 0]),
      ...origin,
    ], 24 * i);
  });
  const source = matterCode();
  const measured = countHashes ? 'var<private> materialHashes: u32;\n' +
    source.replace(/(fn mh\([^{]+\{)/, '$1 materialHashes++;') : source;
  const pixels = P * P * panels.length;
  const code = `${measured}\n${transect}\n${BINDS}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let k = id.z; let a = given[6u * k]; let b = given[6u * k + 1u]; let at = given[6u * k + 2u];
  if (id.x >= ${P}u || id.y >= ${P}u) { return; }
  let fp = a.y / ${P}.0;
  let q = vec2f((f32(id.x) + 0.5) * fp, a.y - (f32(id.y) + 0.5) * fp) + at.xy;
  let wall = a.z > 0.5;
  let p = select(vec3f(q, 0.0), vec3f(q.x, 0.0, q.y), wall);
  let n = select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, -1.0, 0.0), wall);
  let v = select(vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0), wall);
  let u = vec3f(1.0, 0.0, 0.0);
  let camera = given[6u * k + 3u];
  let localM = q - at.xy;
  var eye = normalize(n - 0.45 * v + 0.1 * u);
  if (camera.y > 0.0) {
    eye = normalize(a.y * n + (camera.x - localM.y) * v + (0.5 * a.y - localM.x) * u);
  }
  // source: reference low sun and its complementary elevation
  let lightAxis = -0.8 * u + 0.42 * v;
  let sun = normalize(select(0.42 * n + lightAxis, length(lightAxis) * n + 0.42 * normalize(lightAxis), camera.w > 0.5));
  let radiusRad = 0.005;
  var recipe = unpack_material(u32(a.x));
  var land = Transect(n, vec3f(0), 0.0, a.w, b.y);
  if (camera.z > 0.5) {
    let origin = given[6u * k + 5u];
    land = transect(p, n, fp, a.w, b.y, u32(camera.z), origin.x, origin.yzw);
    recipe.transportMS = land.flowMS;
    recipe.shoreGrade = land.grade;
  }
  let cause = Cause(b.x, 0.5, land.normal.z, land.age);
  surfaceWeather = vec2f(land.wet, at.w);
  let young = mat_young(recipe, p, land.normal, fp, cause);
  let aged = mat_aged(recipe, young, p, fp, cause);
  var m = surfaceMaterial(recipe, p, land.normal, fp, aged);
  var visible = 1.0;
  if (b.z <= 0.5) { visible = recipeSun(recipe, p, land.normal, fp, cause, sun, radiusRad); }
  surfaceWeather = vec2f(0.0);
  if (at.z > 0.0) {
    m.film = u32(at.z) - 1u;
    // source: one scattering optical depth of deposited particles, in micrometres
    m.film_um = 1e6 / substance_row(m.film).scatter;
  }
  let s = matter_skin(m);
  let view = mirrorView(s, n, eye);
  let soft = b.z > 0.5;

  let up = vec3f(0.0, 0.0, 1.0);
  let direct = vec3f(5.2, 4.7, 4.0);
  let skyLight = vec3f(0.62, 0.78, 1.0) * select(0.55, 2.3, soft);
  let skySeen = skyLight * (0.7 + 0.3 * dot(view.direction, up)) / 3.14159265;
  let skyPart = skyShare(view, up);
  var footprintM = select(max(fp, a.y * view.spread.y), fp, any(s.through > vec3f(0.0)));
  var floorM = q;
  var towards = up;
  if (camera.y > 0.0) {
    let ray = groundRay(view, up);
    let distanceM = localM.y / -ray.z;
    floorM = vec2f(q.x, 0.0) + distanceM * ray.xy;
    footprintM = max(fp, distanceM * view.spread.y);
    towards = -ray;
  }
  let water = given[6u * k + 4u];
  let seesThrough = m.thick_m > 0.0 && any(s.through > vec3f(0.0));
  var behind = vec3f(0.0);
  var bounce = vec3f(0.0);
  if (water.w > 0.0) {
    // source: deep diffuse water reflectance from the waters face, illuminated through the underside of the slab
    var down = skyLight;
    if (!soft) { down += direct * max(0.0, dot(n, sun)); }
    behind = water.xyz * matter_sky_behind(s, down, sun);
    bounce = behind;
  } else {
    let groundCellM = select(max(footprintM, 100.0), footprintM, camera.y > 0.0 || seesThrough);
    let ground = matter_skin(mat_at(u32(b.w), vec3f(floorM, 0.0), up, groundCellM, Cause(0.0, 0.5, 1.0, a.w)));
    behind = matter_sky(ground, skyLight, towards);
    if (!soft) { behind += matter_sun(ground, sun, radiusRad, towards) * direct * mix(1.0, ground.open, 0.7); }
    bounce = behind;
    if (!soft) {
      // source: first-bounce warm sunlight reflected from sunlit neighbouring stones onto shaded undersides
      bounce += s.sent * direct * (max(0.0, dot(n, sun)) * 0.14 / 3.14159265);
    }
  }
  let sky = hemisphereAmbient(s.n, up, skyLight * (0.85 + 0.15 * dot(s.n, normalize(n + v))), bounce);
  let reflected = mix(behind, skySeen, skyPart);
  var light = matterSurroundings(s, eye, sky, reflected, behind);
  if (!soft) { light += visible * matter_sun(s, sun, radiusRad, eye) * direct * smoothstep(0.02, 0.38, s.open); }
  if (m.kelvin > 0.0) {
    // source: projected solid angle of a uniform solar disc times its band radiance, scaled to the reference green beam
    let radius = sin(radiusRad);
    let flux = 3.14159265 * radius * radius * planck(log(${solarTemperatureK}.0)).y;
    light += matter_warm(s, m.kelvin) * (direct.y / flux);
  }
  let c = pow(clamp(1.0 - exp(-1.25 * light), vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2));
  let o = 3u * (k * ${P * P}u + id.y * ${P}u + id.x);
  out[o] = c.x; out[o + 1u] = c.y; out[o + 2u] = c.z;
  ${countHashes ? 'out[' + 3 * pixels + 'u + o / 3u] = f32(materialHashes);' : ''}
}`;
  return { code, table: table.words(EYE, 'surface'), given, size: (countHashes ? 4 : 3) * pixels, groups: Math.ceil(P / 8), panels };
}
