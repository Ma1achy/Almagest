import type { Frame, Vec3 } from '../core/frames';
import { numberOf } from '../names/number';
import { starKind, worldKind } from '../names/where';
import type { flightField } from './flight-fields';
import type { FlightStep } from './flight-frame';
import type { Delivery, Preparation } from './flight-load';

export interface Times {
  frame: number;
  chipMs: number | null;
  pageMs: number | null;
}

const ms = (v: number | null) => v === null ? 'not in yet' : v.toFixed(2) + ' ms';
const number = (x: number) => x.toPrecision(3);

function reading(view: string, field: ReturnType<typeof flightField>) {
  if (!field) return ['galaxy forms', 'dust', 'gas', 'density', 'zones', 'height', 'warmth', 'rain', 'matter', 'where things stand'].includes(view)
    ? 'not in yet' : '';
  if (field.form) return 'Disc scale ' + number(field.discScaleKpc) + ' kpc  Bulge radius ' + number(field.bulgeRadiusKpc) + ' kpc';
  if (field.densityOverMean !== undefined) return number(field.densityOverMean) + ' times mean';
  if ('totalDens' in field) return 'Relative stellar density ' + number(field.totalDens);
  if (field.dustSunPc3 !== undefined) return number(field.dustSunPc3) + ' Suns/pc3';
  if (field.atomicSunPc3 !== undefined) return 'Atomic ' + number(field.atomicSunPc3) + ' Molecular ' + number(field.molecularSunPc3) + ' Suns/pc3';
  if (field.heightM !== undefined) return 'Landing site ' + field.heightM.toFixed(0) + ' m';
  if (field.warmthK !== undefined) return 'Landing site ' + number(field.warmthK) + ' K';
  if (field.rainMYear !== undefined) return 'Landing site ' + number(field.rainMYear) + ' m/year';
  if (field.matter) return field.matter.filter(m => m.share > 0).map(m => m.name + ' ' + Math.round(m.share * 100) + '%').join(' ');
  if (field.belts) return field.belts.map(b => b.name).join(' ');
  if (field.grass !== undefined) return 'Cover  Grass ' + number(field.grass) + ' Wood ' + number(field.wood);
  return '';
}

export const flightTime = ({ frame, chipMs, pageMs }: Times) =>
  'Frame ' + frame + '  Chip ' + ms(chipMs) + '  Page ' + ms(pageMs);

export function flightLabel(seed: number, step: FlightStep, field: ReturnType<typeof flightField>,
  loading: Delivery | undefined, times?: Times, made?: Preparation) {
  const { frame, moment, stage, view, target, visit, galaxy } = step;
  if (times && times.frame !== frame) throw RangeError('Match the chip and page times to their frame');
  const chipMs = times?.chipMs ?? null, pageMs = times?.pageMs ?? null;
  const address = target && numberOf(target);
  const kind = visit ? target?.body === visit.planet.id ? worldKind(visit.planet) : starKind(visit.sun) : galaxy?.record.galaxy.kind;
  const lines = [
    ['Seed ' + seed, stage, kind, address].filter(Boolean).join('  '),
    [view === 'zones' ? 'Belt zones' : view, reading(view, field)].filter(Boolean).join('  '),
    flightTime({ frame, chipMs, pageMs }),
  ];
  if (made) lines.push(made.worker + '  ' + made.part + '  ' + ms(made.madeMs));
  else if (stage === 'load') lines.push(loading ?
    loading.worker + '  Level ' + loading.level + '  Cell ' + loading.cell.join(' ') + '  ' + ms(loading.madeMs) +
      '  Galaxies ' + loading.galaxies + ' of ' + loading.total + '  Total ' + ms(loading.elapsedMs) : 'Making web cells');
  const { cell, offset } = step.eye;
  const eye = { frame: step.eye.frame.id, unitPc: step.eye.frame.unitPc, cell, offset };
  return { seed, frame, moment: String(moment), elapsedS: step.elapsedS, stage, view, address, kind, eye,
    axes: step.rows, worldSeed: visit && target?.body === visit.planet.id ? visit?.worldSeed : undefined,
    made, loading: stage === 'load' ? loading : undefined, chipMs, pageMs, lines };
}

interface Overlay {
  space(frame: Frame): number;
  line(space: number, a: Vec3, b: Vec3, colour: number): void;
  text(space: number, at: Vec3, text: string, colour: number, xPx: number, yPx: number, dotPx: number): void;
}

export function flightOverlay(out: Overlay, screen: number, lines: string[], field: ReturnType<typeof flightField>, system?: Frame) {
  lines.forEach((line, i) => out.text(screen, [0, 0, 0], line, 0xffffffff, 140, 12 + i * 20, 2));
  if (!system || !field) return;
  const paths = field.orbits?.map(o => o.points) ?? field.belts?.flatMap(b => b.edges);
  if (!paths) return;
  const space = out.space(system);
  for (const points of paths) for (let i = 1; i < points.length; i++)
    out.line(space, points[i - 1]!, points[i]!, 0xffffffff);
}
