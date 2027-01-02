import { Table } from '../../../../core/memory/table';
import type { AirLamp } from '../../../../universe/systems/air/gives';
import { skyBandsUm, skyRgb } from '../../light/sky/bands';

export const airHead = new Table('AIR', {
  globe: ['radiusKm', 'topKm', 'scatCount:u32', 'order:u32'],
  harmonics: ['nc:u32', 'nz:u32', 'znLen:u32', 'axLen:u32'],
  sizes: ['tz:u32', 'tm:u32', 'sunCount:u32', 'shellCount:u32'],
  surface: ['hasLevel:u32', 'hasGround:u32', 'sea:u32', 'waves'],
  field: ['hasDome:u32', 'denseCount:u32', 'hasSolved:u32', 'hasBare:u32'],
  albedo: 1, night: 1, mist: 1, fbar: 1, rgb: 3, refr: 1, lam: 1,
  optics: ['offSuns:u32', 'offAir:u32', 'offPhases:u32', 'offShells:u32'],
  cells: ['offGround:u32', 'offLevel:u32', 'offDense:u32', 'offDome:u32'],
} as const);

const sun = new Table('AIR_SUN', {
  source: ['east', 'north', 'up', 'radiusRad'], flux: 1, phase: ['plate:u32'],
} as const);

const shell = new Table('AIR_SHELL', {
  profile: ['heightKm', 'loKm', 'hiKm', 'up'], light: ['red', 'green', 'blue', 'gamma'],
  chemistry: ['scaleKm', 'thermalPower', 'densityPower', 'speciesPower'], waves: ['count:u32'],
} as const);

const mode = new Table('AIR_MODE', {
  direction: ['x', 'y', 'z', 'seed:u32'], phase: ['horizontalRadKm', 'verticalRadKm', 'packetKm', 'phaseRad'],
  amplitude: ['amplitudeKm', 'saturationKm'],
} as const);

const constant = (name: string) => name.replace(/[A-Z]/g, c => '_' + c).toUpperCase();

export function airOffsets(): string {
  const fields = Object.entries(airHead.shape).flatMap(([row, fields]) => {
    const start = airHead.float(row as keyof typeof airHead.shape);
    return (typeof fields === 'number' ? [row] : fields).map((field, index) =>
      `const AIR_H_${constant(field.split(':')[0]!)}: u32 = ${start + index}u;`);
  });
  const records = [shell, mode, sun].flatMap(table => [
    `const ${table.prefix}_WORDS: u32 = ${table.rows * 4}u;`,
    ...Object.entries(table.at).map(([name, row]) =>
      `const ${table.prefix}_${constant(name)}: u32 = ${4 * row}u;`),
  ]);
  return [...fields, ...records].join('\n');
}

export function airExtentKm(data: Float32Array): number {
  const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
  let topKm = data[airHead.float('globe', 'topKm')]!;
  const count = words[airHead.float('sizes', 'shellCount')]!;
  let offset = 12 + words[airHead.float('optics', 'offShells')]!;
  // source: glow.rs, the RGB inverse occupies 12 words, then shells integrated to 2.6 scale heights.
  for (let i = 0; i < count; i++) {
    const countModes = words[offset + shell.float('waves', 'count')]!;
    topKm = Math.max(topKm, data[offset]! + 2.6 * data[offset + 2]!);
    offset += 4 * (shell.rows + countModes * mode.rows);
  }
  return topKm;
}

export function starLight(data: Float32Array): number[] {
  const words = new Uint32Array(data.buffer, data.byteOffset, data.length), first = words[airHead.float('optics', 'offSuns')]!, count = words[airHead.float('sizes', 'sunCount')]!, light = skyBandsUm.map(() => 0);
  for (let i = 0; i < count; i++) light.forEach((_, band) => { light[band]! += data[first + 4 * (i * sun.rows + sun.at.flux) + band]!; });
  return light;
}

export function starRadiance(data: Float32Array): number[] {
  const words = new Uint32Array(data.buffer, data.byteOffset, data.length), first = words[airHead.float('optics', 'offSuns')]!, most = skyBandsUm.map(() => 0);
  for (let i = 0; i < words[airHead.float('sizes', 'sunCount')]!; i++) {
    const at = first + 4 * i * sun.rows, radiusRad = data[at + 3]!;
    if (radiusRad > 0) most.forEach((was, band) => { most[band] = Math.max(was, data[at + 4 * sun.at.flux + band]! / (Math.PI * radiusRad * radiusRad)); });
  }
  return most;
}

const NODES = 768, PHASE_WORDS = 16, NODE_TABLE = 14, MUCH_TABLE = 11;
// source: OURS, what each scatterer sends for as much of it as stands in a place is the same at every height, so it is read where the scatterer is thickest: where a layer ends, one table is nought while the other, of another spacing, is not yet
export function withStrengths(data: Float32Array): Float32Array {
  const words = new Uint32Array(data.buffer, data.byteOffset, data.length), air = words[airHead.float('optics', 'offAir')]!, phases = words[airHead.float('optics', 'offPhases')]!;
  const count = words[airHead.float('globe', 'scatCount')]!, heights = words[airHead.float('harmonics', 'nz')]!;
  if (!air || !phases) return data;
  const sent = words[air + NODE_TABLE]! + 5 * NODES, much = words[air + MUCH_TABLE]!;
  for (let kind = 0; kind < count; kind++) {
    const muchAt = (node: number) => {
      const at = node * (heights - 1) / (NODES - 1), low = Math.min(Math.floor(at), heights - 2), here = data[much + low * count + kind]!;
      return here + (at - low) * (data[much + (low + 1) * count + kind]! - here);
    };
    let thickest = 0;
    for (let node = 1; node < NODES; node++) if (muchAt(node) > muchAt(thickest)) thickest = node;
    const most = muchAt(thickest);
    for (let band = 0; band < 4; band++) data[phases + kind * PHASE_WORDS + band] = most > 0 ? data[sent + 4 * (thickest * count + kind) + band]! / most : 0;
  }
  return data;
}

export function packVacuumAir(radiusM: number, albedo: readonly number[], night: readonly number[], lamps: readonly AirLamp[]): Float32Array {
  const out = new Float32Array(4 * (airHead.rows + lamps.length * sun.rows));
  airHead.writeSome({
    globe: { radiusKm: radiusM * 1e-3, topKm: 0, scatCount: 0, order: 0 },
    sizes: { tz: 0, tm: 0, sunCount: lamps.length, shellCount: 0 },
    albedo, night, lam: skyBandsUm, rgb: [0, 1, 2].flatMap(c => skyRgb.map(b => b[c]!)),
    optics: { offSuns: airHead.rows * 4, offAir: 0, offPhases: 0, offShells: 0 },
  }, out);
  for (const [i, lamp] of lamps.entries()) {
    const [east, north, up] = lamp.eastNorthUp;
    sun.write({ source: { east, north, up, radiusRad: lamp.radiusRad }, flux: lamp.fluxWm2Um, phase: { plate: 0 } },
      out, airHead.rows + i * sun.rows);
  }
  return out;
}
