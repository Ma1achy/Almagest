import transect from './transect.wgsl?raw';
import { solarTemperatureK } from '../../../core/physics/constants';
import { KINDS } from '../../simulate/matter/kinds';
import { fragments, sections } from '../../simulate/matter/sections';
import { groundRows } from './surface/ground';
import { EYE, measuredMatterCode } from './sheet.dev';
import { MatterTable } from './table';
import type { MaterialRow } from '../../../core/physics/matter/types';

export interface SlantView {
  readonly label: string;
  readonly row: MaterialRow;
  readonly mode: 'ground' | 'wall';
  readonly age: number;
  readonly wet: number;
  readonly eyeHeightM: number;
  readonly distanceM: number;
  readonly pitchDeg: number;
  readonly yawDeg: number;
  readonly fovDeg: number;
  readonly sunElevationDeg: number;
  readonly sunAzimuthDeg: number;
  readonly reliefScaleM: number;
  readonly originM: readonly [number, number];
  readonly flowMS: readonly [number, number];
  readonly shoreGrade: number;
  readonly kelvin?: number;
}

const litterRow = groundRows(['leaves'], { seed: 1, gravity: 9.81, ageGyr: 2, air: true, rainMm: 800 })[0]!;

export const SLANT_VIEWS: Record<string, SlantView> = {
  'beach-pebbles-dry': {
    label: 'beach pebbles dry', row: KINDS.shingle(1), mode: 'ground', age: .35, wet: 0,
    eyeHeightM: .85, distanceM: 0, pitchDeg: -36, yawDeg: 0, fovDeg: 52,
    sunElevationDeg: 24, sunAzimuthDeg: 245, reliefScaleM: .035, originM: [3.1, 1.7], flowMS: [.4, .2], shoreGrade: .1,
  },
  'beach-pebbles-wet': {
    label: 'beach pebbles wet', row: KINDS.shingle(1), mode: 'ground', age: .35, wet: .68,
    eyeHeightM: .85, distanceM: 0, pitchDeg: -36, yawDeg: 0, fovDeg: 52,
    sunElevationDeg: 22, sunAzimuthDeg: 25, reliefScaleM: .035, originM: [3.1, 1.7], flowMS: [.4, .2], shoreGrade: -.15,
  },
  'granite-face': {
    label: 'granite face', row: KINDS.granite(1), mode: 'wall', age: .35, wet: 0,
    eyeHeightM: 1.5, distanceM: 1.45, pitchDeg: 4, yawDeg: 24, fovDeg: 54,
    sunElevationDeg: 27, sunAzimuthDeg: 215, reliefScaleM: .028, originM: [2.4, 1.2], flowMS: [0, 0], shoreGrade: 0,
  },
  'basalt-column': {
    label: 'basalt column top', row: KINDS.basalt(1), mode: 'ground', age: .38, wet: 0,
    eyeHeightM: 1.05, distanceM: 0, pitchDeg: -38, yawDeg: 10, fovDeg: 52,
    sunElevationDeg: 26, sunAzimuthDeg: 235, reliefScaleM: .024, originM: [1.8, 2.3], flowMS: [0, 0], shoreGrade: 0,
  },
  sandstone: {
    label: 'sandstone face', row: KINDS.sandstone(1), mode: 'wall', age: .4, wet: 0,
    eyeHeightM: 1.5, distanceM: 1.75, pitchDeg: 5, yawDeg: 26, fovDeg: 54,
    sunElevationDeg: 28, sunAzimuthDeg: 220, reliefScaleM: .035, originM: [3.2, 1.4], flowMS: [0, 0], shoreGrade: 0,
  },
  scree: {
    label: 'scree slope', row: KINDS.scree(1), mode: 'ground', age: .45, wet: 0,
    eyeHeightM: 1.25, distanceM: 0, pitchDeg: -32, yawDeg: 0, fovDeg: 54,
    sunElevationDeg: 26, sunAzimuthDeg: 240, reliefScaleM: .085, originM: [4.2, 2.1], flowMS: [0, .5], shoreGrade: 0,
  },
  'soil-litter': {
    label: 'soil with litter', row: litterRow, mode: 'ground', age: .55, wet: .15,
    eyeHeightM: .95, distanceM: 0, pitchDeg: -38, yawDeg: 0, fovDeg: 54,
    sunElevationDeg: 25, sunAzimuthDeg: 235, reliefScaleM: .04, originM: [2.7, 1.9], flowMS: [0, 0], shoreGrade: 0,
  },
  'seabed-sand': {
    label: 'seabed sand', row: KINDS['seabed sand'](1), mode: 'ground', age: .25, wet: .2,
    eyeHeightM: 1.1, distanceM: 0, pitchDeg: -34, yawDeg: 0, fovDeg: 52,
    sunElevationDeg: 22, sunAzimuthDeg: 245, reliefScaleM: .018, originM: [3.1, 1.7], flowMS: [.85, -.35], shoreGrade: 0,
  },
  'pebbles-quartz': {
    label: 'quartz beach close', row: fragments(sections.quartz), mode: 'ground', age: .3, wet: .55,
    eyeHeightM: .42, distanceM: 0, pitchDeg: -48, yawDeg: 0, fovDeg: 50,
    sunElevationDeg: 24, sunAzimuthDeg: 230, reliefScaleM: .03, originM: [3.1, 1.7], flowMS: [.3, .1], shoreGrade: 0,
  },
  'pebbles-basalt': {
    label: 'basalt beach close', row: fragments(sections.basalt), mode: 'ground', age: .3, wet: .55,
    eyeHeightM: .42, distanceM: 0, pitchDeg: -48, yawDeg: 0, fovDeg: 50,
    sunElevationDeg: 24, sunAzimuthDeg: 230, reliefScaleM: .03, originM: [3.1, 1.7], flowMS: [.3, .1], shoreGrade: 0,
  },
  'pebbles-limestone': {
    label: 'limestone beach close', row: fragments(sections.limestone), mode: 'ground', age: .3, wet: .55,
    eyeHeightM: .42, distanceM: 0, pitchDeg: -48, yawDeg: 0, fovDeg: 50,
    sunElevationDeg: 24, sunAzimuthDeg: 230, reliefScaleM: .03, originM: [3.1, 1.7], flowMS: [.3, .1], shoreGrade: 0,
  },
};

const BINDS = `@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read> given: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;`;

export function slantDraw(view: SlantView, widthPx = 960, heightPx = 600, countHashes = false) {
  const table = new MatterTable();
  const rowIndex = table.add(view.row);
  const rad = (deg: number) => deg * Math.PI / 180;
  const given = new Float32Array([
    rowIndex, view.mode === 'wall' ? 1 : 0, view.age, view.wet,
    view.eyeHeightM, view.distanceM, rad(view.pitchDeg), rad(view.yawDeg),
    rad(view.fovDeg), rad(view.sunElevationDeg), rad(view.sunAzimuthDeg), view.reliefScaleM,
    view.originM[0], view.originM[1], view.flowMS[0], view.flowMS[1],
    view.shoreGrade, view.kelvin ?? 0, 0, 0,
  ]);
  const measured = measuredMatterCode(countHashes);
  const pixels = widthPx * heightPx;
  const code = `${measured}\n${transect}\n${BINDS}
// source: Rayleigh clear-sky luminance gradient and solar aureole for standing-height evaluation
fn skyDome(dir: vec3f, sun: vec3f) -> vec3f {
  let elev = clamp(dir.z, 0.0, 1.0);
  let zenith = vec3f(0.18, 0.36, 0.78);
  let horizon = vec3f(0.62, 0.76, 0.96);
  let glow = pow(max(dot(dir, sun), 0.0), 14.0) * vec3f(0.55, 0.42, 0.25);
  return (mix(horizon, zenith, pow(elev, 0.55)) + glow) * 1.15;
}
fn reliefDepth(recipe: MaterialRow, pt: vec3f, n: vec3f, fp: f32, cause: Cause) -> f32 {
  let wasHeightOnly = heightOnly;
  heightOnly = true;
  let _m = mat_young(recipe, pt, n, fp, cause);
  let h = heightM;
  heightOnly = wasHeightOnly;
  return h;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${widthPx}u || id.y >= ${heightPx}u) { return; }
  let a = given[0]; let cam = given[1]; let env = given[2]; let orig = given[3]; let extra = given[4];
  let wall = a.y > 0.5;
  let pitch = cam.z;
  let yaw = cam.w;
  let fov = env.x;
  let aspect = ${widthPx}.0 / ${heightPx}.0;
  let tanHalf = tan(0.5 * fov);
  let ndcX = (2.0 * (f32(id.x) + 0.5) / ${widthPx}.0 - 1.0) * aspect * tanHalf;
  let ndcY = (1.0 - 2.0 * (f32(id.y) + 0.5) / ${heightPx}.0) * tanHalf;
  let fwd = normalize(vec3f(sin(yaw) * cos(pitch), cos(yaw) * cos(pitch), sin(pitch)));
  let right = normalize(cross(fwd, vec3f(0.0, 0.0, 1.0)));
  let camUp = cross(right, fwd);
  let ray = normalize(fwd + ndcX * right + ndcY * camUp);
  let sunEl = env.y;
  let sunAz = env.z;
  let sun = normalize(vec3f(cos(sunEl) * sin(sunAz), cos(sunEl) * cos(sunAz), sin(sunEl)));
  let radiusRad = 0.00465;
  let up = vec3f(0.0, 0.0, 1.0);
  let eyePos = select(vec3f(orig.x, orig.y, cam.x), vec3f(orig.x, -cam.y, orig.y + cam.x * 0.1), wall);
  let baseN = select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, -1.0, 0.0), wall);
  let denom = dot(ray, baseN);
  var colour = skyDome(ray, sun);
  let hitValid = select(denom < -0.008, denom < -0.05, wall);
  if (hitValid) {
    let planeDist = select(-eyePos.z / denom, -eyePos.y / denom, wall);
    var p = eyePos + ray * planeDist;
    let dRayX = (2.0 * aspect * tanHalf / ${widthPx}.0) * (right - ray * dot(right, ray));
    let dRayY = (-2.0 * tanHalf / ${heightPx}.0) * (camUp - ray * dot(camUp, ray));
    let acrossM = (planeDist * dRayX - ray * (planeDist * dot(dRayX, baseN) / denom));
    let downM = (planeDist * dRayY - ray * (planeDist * dot(dRayY, baseN) / denom));
    pixelAcrossM = acrossM;
    pixelDownM = downM;
    let fp = max(length(acrossM), length(downM));
    var recipe = unpack_material(u32(a.x));
    recipe.transportMS = vec3f(orig.zw, 0.0);
    recipe.shoreGrade = extra.x;
    let cause = Cause(0.0, 0.5, baseN.z, a.z);
    // source: parallax height-field refinement along the camera ray against live heightM
    let reliefM = env.w;
    if (reliefM > 0.0 && fp < 0.05) {
      let stepRay = ray / max(-denom, 0.25);
      var tLo = -reliefM;
      var tHi = reliefM;
      var prevF = 1.0;
      for (var s = 0u; s < 6u; s++) {
        let t = mix(-reliefM, reliefM, f32(s) / 5.0);
        let probe = p + stepRay * t;
        let zProbe = select(probe.z, -probe.y, wall);
        let fVal = zProbe - reliefDepth(recipe, probe, baseN, fp, cause);
        if (fVal <= 0.0 && prevF > 0.0) {
          tLo = mix(-reliefM, reliefM, f32(max(s, 1u) - 1u) / 5.0);
          tHi = t;
          break;
        }
        prevF = fVal;
      }
      for (var b = 0u; b < 4u; b++) {
        let tMid = 0.5 * (tLo + tHi);
        let probe = p + stepRay * tMid;
        let zProbe = select(probe.z, -probe.y, wall);
        let fVal = zProbe - reliefDepth(recipe, probe, baseN, fp, cause);
        if (fVal > 0.0) { tLo = tMid; } else { tHi = tMid; }
      }
      p = p + stepRay * (0.5 * (tLo + tHi));
    }
    var n = baseN;
    if (!wall) {
      let swell = wave3(vec3f(p.xy / 3.8, 0.0), recipe.seed + 101u);
      n = bend(baseN, vec3f(swell.x, swell.y, 0.0) * 0.045);
    } else {
      let broad = wave3(p / 1.4, recipe.seed + 103u);
      n = bend(baseN, vec3f(broad.x, 0.0, broad.z) * 0.14);
    }
    let eye = -ray;
    surfaceWeather = vec2f(a.w, extra.y);
    let young = mat_young(recipe, p, n, fp, cause);
    let aged = mat_aged(recipe, young, p, fp, cause);
    let m = surfaceMaterial(recipe, p, n, fp, aged);
    let visible = recipeSun(recipe, p, n, fp, cause, sun, radiusRad);
    surfaceWeather = vec2f(0.0);
    let s = matter_skin(m);
    let view = mirrorView(s, n, eye);
    let direct = vec3f(5.4, 4.9, 4.2);
    let skyIrrad = vec3f(0.58, 0.76, 1.04) * 0.72;
    let skySeen = skyDome(vec3f(view.direction.xy, max(view.direction.z, 0.02)), sun) * 0.55;
    let skyPart = skyShare(view, up);
    let bounce = s.sent * (skyIrrad * 0.35 + direct * (max(0.0, dot(n, sun)) * 0.22)) / 3.14159265;
    let ambient = hemisphereAmbient(s.n, up, skyIrrad * (0.85 + 0.15 * dot(s.n, up)), bounce);
    let reflected = mix(bounce, skySeen, skyPart);
    var light = matterSurroundings(s, eye, ambient, reflected, bounce);
    light += visible * matter_sun(s, sun, radiusRad, eye) * direct * mix(s.open * s.open, s.open, 0.5);
    if (m.kelvin > 0.0) {
      let radius = sin(radiusRad);
      let flux = 3.14159265 * radius * radius * planck(log(${solarTemperatureK}.0)).y;
      light += matter_warm(s, m.kelvin) * (direct.y / flux);
    }
    // source: subtle Beer-Lambert aerial perspective at standing-view horizon distances
    let haze = 1.0 - exp(-planeDist * 0.0025);
    colour = mix(light, skyDome(ray, sun), haze);
  }
  let c = pow(clamp(1.0 - exp(-1.25 * colour), vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2));
  let o = 3u * (id.y * ${widthPx}u + id.x);
  out[o] = c.x; out[o + 1u] = c.y; out[o + 2u] = c.z;
  ${countHashes ? 'out[' + 3 * pixels + 'u + o / 3u] = f32(materialHashes);' : ''}
}`;
  return { code, table: table.words(EYE, 'surface'), given, size: (countHashes ? 4 : 3) * pixels, groupsX: Math.ceil(widthPx / 8), groupsY: Math.ceil(heightPx / 8), widthPx, heightPx };
}
