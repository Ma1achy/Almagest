import { cameraEye, cameraFocalPx, cameraRotationMatrix, type CameraState, type FlightFrames } from '../core/camera';
import { Namer } from '../names/name';
import { realOf } from '../names/real';
import { numberOf } from '../names/number';
import { PC_PER_KM } from '../core/frames';
import { held, lightOf, starOf } from '../session/star';
import { galaxySeed } from '../universe/address';
import type { StarSystem } from '../universe/systems/record';
import type { GalaxyAt } from '../names/where';
import { fromEye } from '../photometric/body/frame';
import { DEEPEST, texelM } from '../photometric/body/land/cube';
import { AU_M, type BodyScene } from '../photometric/body/scene';
import { neighbours } from '../photometric/deep-field';
import { RADIATIVE_SPLAT_3D_FLOATS, Word } from '../photometric/types';
import { AMBER, BLACK, DIM, Dots, GREEN, GREY, WHITE, fit, ink, measure, type Box } from '../ui/screen';

const M_PER_PC = 1000 / PC_PER_KM;
const SKY_INK = ink('#78c8ff');
const STAR_INK = ink('#ffe49e');

export interface ProofMark {
  kind: 'galaxy' | 'star' | 'world';
  name: string;
  x: number;
  y: number;
  radiusPx?: number;
  shines?: boolean;
}

export interface ProofMsByPart {
  cpuTotal: number;
  hierarchy: number;
  starfield: number;
  upload: number;
  gpuTotal: number | null;
  body: number | null;
  compose: number | null;
}

export interface ProofReadout {
  distanceToGroundM: number | null;
  distanceText: string;
  frameId: string;
  patchesByLevel: Record<number, number>;
  patchTotal: number;
  pagesHeld: number;
  deepestLevel: number;
  starsDrawn: number;
  galaxiesDrawn: number;
  rays: number;
  moment: string | null;
  failedPages: number;
  msByPart: ProofMsByPart;
  loading: string[];
}

/** Exact TypeScript twin of `land_level_rgb(level: u32)` in `shaders/photometric/body/land.wgsl`. */
export function patchLevelColour(level: number): [number, number, number] {
  const l = Math.min(Math.max(Math.floor(level), 0), DEEPEST);
  const a = 6.2831853 * (0.62 - 0.88 * (l / 25));
  const step = (l & 1) === 1 ? 1.04 : 0.86;
  const ch = (phase: number) => {
    const base = Math.min(1, Math.max(0.08, 0.54 + 0.42 * Math.cos(a + phase)));
    return Math.min(1, base * step);
  };
  return [ch(0), ch(-2.0943951), ch(2.0943951)];
}

const rgbInk = (c: readonly [number, number, number]) =>
  ((0xff << 24) |
    (Math.round(Math.min(1, Math.max(0, c[2])) * 255) << 16) |
    (Math.round(Math.min(1, Math.max(0, c[1])) * 255) << 8) |
    Math.round(Math.min(1, Math.max(0, c[0])) * 255)) >>> 0;

export function formatDistanceM(metres: number | null): string {
  if (metres === null || !Number.isFinite(metres)) return 'no ground';
  const m = Math.max(0, metres);
  if (m >= 1e6 * M_PER_PC) return `${(m / (1e6 * M_PER_PC)).toFixed(2)} Mpc`;
  if (m >= 1e3 * M_PER_PC) return `${(m / (1e3 * M_PER_PC)).toFixed(2)} kpc`;
  if (m >= 0.1 * M_PER_PC) return `${(m / M_PER_PC).toFixed(2)} pc`;
  if (m >= 0.05 * AU_M) return `${(m / AU_M).toFixed(3)} AU`;
  if (m >= 1e3) return `${(m / 1e3).toFixed(2)} km`;
  if (m >= 1) return `${m.toFixed(3)} m`;
  return `${(m * 1e3).toFixed(1)} mm`;
}

export function formatTexelScale(metres: number): string {
  if (metres >= 1e3) return `${(metres / 1e3).toFixed(metres >= 1e4 ? 0 : 1)}km`;
  if (metres >= 1) return `${metres.toFixed(metres >= 10 ? 0 : 1)}m`;
  if (metres >= 0.01) return `${(metres * 100).toFixed(1)}cm`;
  return `${(metres * 1e3).toFixed(1)}mm`;
}

function titleWords(id: string): string {
  return id
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map(w => (w.length === 1 ? w.toUpperCase() : w[0]!.toUpperCase() + w.slice(1)))
    .join(' ');
}

export interface ProofNames {
  galaxy: GalaxyAt;
  universeSeed: number;
  system?: StarSystem | null;
  catalogueGalaxies?: readonly { x: number; y: number; where: { galaxy: GalaxyAt } }[];
}

export interface MarkInputs extends ProofNames {
  camera: CameraState;
  kpcPerUnit: number;
  seed: number;
  bodyScene?: BodyScene | null;
  flight?: FlightFrames | null;
  between?: boolean;
  hidden?: Float32Array;
  points: readonly { records: Float32Array; count: number; rows?: Uint32Array; weight?: (i: number) => number }[];
}

let names: Namer | undefined;

export function buildProofMarks(input: MarkInputs): ProofMark[] {
  const { camera, kpcPerUnit, seed, galaxy, universeSeed, system, bodyScene, flight, catalogueGalaxies } = input;
  const w = camera.width, h = camera.height, focal = cameraFocalPx(camera) * (camera.digitalZoom ?? 1);
  const r = cameraRotationMatrix(camera), eye = cameraEye(camera);
  if (names?.seed !== universeSeed) names = new Namer(null, universeSeed);
  const namer = names, parent = galaxySeed(universeSeed, galaxy);
  const marks: ProofMark[] = [];
  function project(x: number, y: number, z: number) {
    const dx = x - eye[0], dy = y - eye[1], dz = z - eye[2];
    const depth = -(r[6]! * dx + r[7]! * dy + r[8]! * dz);
    if (!(depth > 0)) return;
    const px = w / 2 + (r[0]! * dx + r[1]! * dy + r[2]! * dz) * focal / depth;
    const py = h / 2 + (r[3]! * dx + r[4]! * dy + r[5]! * dz) * focal / depth;
    if (!(px >= 0 && py >= 0 && px < w && py < h)) return;
    const cones = input.hidden;
    if (cones) for (let i = 0; i < cones.length && cones[i + 3]; i += 4) {
      const along = dx * cones[i]! + dy * cones[i + 1]! + dz * cones[i + 2]!;
      if (along > 0 && along * along > (dx * dx + dy * dy + dz * dz) * cones[i + 3]! ** 2) return;
    }
    return { x: px, y: py, square: dx * dx + dy * dy + dz * dz };
  }

  if (bodyScene && flight) {
    const toView = fromEye(bodyScene, camera, flight);
    const names = system && namer.bodyNames(galaxy, system.spec, system);
    for (const sphere of bodyScene.spheres) {
      const [a, b, c] = toView(sphere.position);
      if (c >= 0) continue;
      const x = w / 2 - a * focal / c, y = h / 2 - b * focal / c;
      const radiusPx = focal * sphere.radiusM / (1000 * Math.hypot(a, b, c));
      marks.push({ kind: 'world', name: names?.get(sphere.id) ?? titleWords(sphere.id),
        x, y, radiusPx, shines: sphere.albedo === undefined });
    }
  }

  const host = project(0, 0, 0);
  if (host && !input.between) marks.push({ ...host, kind: 'galaxy', name: 'scene' in galaxy
    ? realOf(galaxy.scene) ?? titleWords(galaxy.scene) : numberOf({ galaxy })! });
  if (catalogueGalaxies) {
    for (const { x, y, where } of catalogueGalaxies) {
      const name = numberOf(where);
      if (name) marks.push({ kind: 'galaxy', name, x, y });
    }
  } else {
    neighbours(seed).forEach((m, i) => {
      const spot = project(m.x / kpcPerUnit, m.y / kpcPerUnit, m.z / kpcPerUnit);
      if (spot) marks.push({ ...spot, kind: 'galaxy', name: `Galaxy ${i + 1}` });
    });
  }

  const grid = Math.max(4, Math.round(h / 90)), cols = Math.ceil(w / grid);
  const bright = new Map<number, { x: number; y: number; flux: number; b: Float32Array; words: Uint32Array; o: number }>();
  for (const { records: b, count, weight, rows } of input.points) {
    const words = new Uint32Array(b.buffer, b.byteOffset, b.length);
    for (let j = 0; j < (rows?.length ?? count); j++) {
      const i = rows ? rows[j]! : j, o = i * RADIATIVE_SPLAT_3D_FLOATS;
      const share = weight ? weight(i) : 1;
      if (share <= 0) continue;
      const q = o + Word.quat, own = b[q + 3] === 2;
      const p = project(b[o]! + (own ? b[q]! : 0), b[o + 1]! + (own ? b[q + 1]! : 0), b[o + 2]! + (own ? b[q + 2]! : 0));
      if (!p) continue;
      const flux = share * lightOf(b[o + Word.log_amp]!) / p.square;
      const key = Math.floor(p.y / grid) * cols + Math.floor(p.x / grid);
      if (flux > (bright.get(key)?.flux ?? 0)) bright.set(key, { x: p.x, y: p.y, flux, b, words, o });
    }
  }
  const sorted = [...bright.values()].sort((a, b) => b.flux - a.flux);
  sorted.forEach(({ x, y, b, words, o }, i) => {
    const name = i < 14 ? namer.starWord(galaxy, starOf(parent, null, held(b, words, o))) : '';
    marks.push({ kind: 'star', x, y, name });
  });
  return marks.filter(m => m.x >= 0 && m.x < w && m.y >= 0 && m.y < h);
}

export function paintProofOverlay(dots: Dots, row: ProofReadout, marks: readonly ProofMark[], zoom: number, radius?: number) {
  dots.clear();
  const { w, h } = dots, ms = row.msByPart;
  const lines = [
    `Ground  ${row.distanceText}`,
    `${row.patchTotal} patches   ${row.pagesHeld} pages held`,
    `${row.starsDrawn} stars   ${row.galaxiesDrawn} galaxies`,
    `${row.rays} body rays`,
    `CPU ${ms.cpuTotal.toFixed(1)} ms   Tree ${ms.hierarchy.toFixed(1)}`,
    `Stars ${ms.starfield.toFixed(1)}   Upload ${ms.upload.toFixed(1)}`,
    ms.gpuTotal == null ? 'GPU timing unavailable' : `Last GPU ${ms.gpuTotal.toFixed(1)} ms   Body ${ms.body?.toFixed(1)}   Display ${ms.compose?.toFixed(1)}`,
    `Loading  ${row.loading.join(', ') || 'none'}`,
  ];
  const swatch = radius && w >= 432 ? 96 : 58, rows = Math.ceil((DEEPEST + 1) / 2);
  const left = w - 2 * swatch - 5, rw = Math.min(230, w < 340 ? w - 10 : left - 12);
  const top = w < 340 ? lines.length * 10 + 10 : 5;
  const taken: Box[] = [{ x: 1, y: 1, w: rw + 8, h: lines.length * 10 + 5 },
    { x: left - 4, y: top - 4, w: 2 * swatch + 8, h: rows * 10 + 16 }];
  const occupied = (b: Box) => taken.some(a => b.x < a.x + a.w && b.x + b.w > a.x && b.y < a.y + a.h && b.y + b.h > a.y);
  const labels: { box: Box; name: string; colour: number }[] = [];
  for (const m of marks) {
    const x = Math.floor(m.x / zoom), y = Math.floor(m.y / zoom);
    const colour = m.kind === 'star' ? STAR_INK : m.kind === 'galaxy' ? SKY_INK : m.shines ? AMBER : GREEN;
    const r = m.kind === 'world' ? Math.max(4, Math.min(22, Math.round(m.radiusPx! / zoom))) : 3;
    if (m.kind === 'world') dots.frame(x - r, y - r, 2 * r + 1, 2 * r + 1, colour);
    else if (m.kind === 'galaxy') {
      for (const i of [-1, 1]) for (const j of [-1, 1]) dots.line(x, y + r * i, x + r * j, y, colour);
    } else if (m.name) {
      dots.line(x - 2, y, x + 2, y, colour);
      dots.line(x, y - 2, x, y + 2, colour);
    }
    dots.dot(x, y, colour);
    if (!m.name) continue;
    const tw = measure(m.name) + 4;
    for (const dy of [0, 10, -10, 20, -20]) {
      const box = { x: x + r + tw + 3 < w ? x + r + 3 : x - r - tw - 3, y: y - 4 + dy, w: tw, h: 9 };
      if (box.x < 0 || box.y < 0 || box.y + box.h > h || occupied(box)) continue;
      taken.push(box);
      labels.push({ box, name: m.name, colour });
      break;
    }
  }
  for (const b of taken) dots.rect(b.x, b.y, b.w, b.h, BLACK);
  for (const { box, name, colour } of labels) dots.text(name, box.x + 2, box.y + 1, colour);
  lines.forEach((line, i) => dots.text(fit(line, rw), 5, 5 + i * 10, i === 0 ? WHITE : i === lines.length - 1 && row.loading.length ? AMBER : GREY));
  dots.text(swatch === 96 ? 'Level   Patches   Texel size' : 'Level   Patches', left, top, WHITE);
  for (let l = 0; l <= DEEPEST; l++) {
    const x = left + Math.floor(l / rows) * swatch, y = top + 11 + (l % rows) * 10;
    const count = row.patchesByLevel[l] ?? 0, colour = count ? WHITE : DIM;
    dots.rect(x, y, 6, 6, rgbInk(patchLevelColour(l)));
    dots.text(`L${l}`, x + 9, y, colour);
    dots.text(String(count), x + 31, y, colour);
    if (swatch === 96) dots.text(formatTexelScale(texelM(radius!, l)), x + 58, y, colour);
  }
}
