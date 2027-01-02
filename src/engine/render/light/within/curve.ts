import type { WalkFault } from '../../../../core/physics/light/within/walk';
import { withinHitCode, type WithinHit } from './hit';
import type { WithinPoint } from './gives';
import { surfaceProfile } from './surface';
import { Table } from '../../../../core/memory/table';
import { failed, succeeded, type Result } from '../../../../core/result';
import { exitTable, exitWords, type Profile } from './profile';
import response from './response.wgsl?raw';
import lookup from './lookup.wgsl?raw';

const header = new Table('CHORD', { limits: ['firstM', 'lastM', 'intervals'] } as const);
const sample = new Table('SECTION', { reflected: exitTable.rows, transmitted: exitTable.rows } as const);

export type CurveFault = { readonly kind: 'invalid-chords'; readonly says: string };

export function packCurve(profiles: readonly Profile[]): Result<Float32Array<ArrayBuffer>, CurveFault> {
  const firstM = profiles[0]?.thicknessM, lastM = profiles.at(-1)?.thicknessM;
  if (firstM === undefined || lastM === undefined || !(Math.fround(firstM) > 0 && Number.isFinite(Math.fround(lastM)))
    || (profiles.length > 1 && !(Math.fround(lastM) > Math.fround(firstM)))) {
    return failed({ kind: 'invalid-chords', says: 'Provide positive, increasing chord lengths in metres.' });
  }
  const intervals = profiles.length - 1;
  const data = new Float32Array(4 * (header.rows + sample.rows * profiles.length));
  header.write({ limits: { firstM, lastM, intervals } }, data);
  for (const [i, profile] of profiles.entries()) {
    const atM = firstM + (lastM - firstM) * i / Math.max(1, intervals);
    if (Math.fround(profile.thicknessM) !== Math.fround(atM)
      || (i > 0 && Math.fround(atM) <= Math.fround(profiles[i - 1]!.thicknessM))) {
      return failed({ kind: 'invalid-chords', says: 'Space the sampled chord lengths evenly.' });
    }
    sample.write({ reflected: exitWords(profile.reflected), transmitted: exitWords(profile.transmitted) }, data, header.rows + i * sample.rows);
  }
  return succeeded(data);
}

export function curveCode(row: string): string {
  return [response, withinHitCode(), header.wgsl(), sample.wgsl(), exitTable.wgsl(),
    'fn within_row(row: u32) -> vec4f { return ' + row + '; }', lookup].join('\n');
}

export function surfaceCurve(point: WithinPoint, chordsM: readonly number[], cosine: number, packets: number, side: WithinHit['side'] = 'front'):
  Result<Float32Array<ArrayBuffer>, CurveFault | WalkFault> {
  const profiles: Profile[] = [];
  for (const thicknessM of chordsM) {
    const measured = surfaceProfile(point, { thicknessM, cosine, packets, side });
    if (!measured.ok) return measured;
    profiles.push(measured.value);
  }
  return packCurve(profiles);
}
