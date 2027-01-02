import { succeeded } from '../../../../core/result';
import type { SkyBand } from '../../../../engine/render/volume/clouds/gives';
import type { VolumeBoundRecord } from '../../../../engine/render/volume/march/layout';
import { jobKey, type Jobs } from '../../../../engine/run/jobs/queue';
import type { Answer } from '../../../../universe/address/faces';
import { ranges } from './bands';
import { skyJobs, type MadeSky, type SkyRequest } from './jobs';
import { along } from './maker';
import type { Air, Laid, Piece } from './pieces';
import { pagesAt, sharesOf, skyPlan } from './plan';
import { forRows, untraced, type Traces } from './traces';

type Queue = Pick<Jobs, 'request' | 'hands'>;
type RecordOfSky = VolumeBoundRecord | undefined;

async function together<T extends object>(requests: Promise<Answer<T>>[]): Promise<Answer<T[]>> {
  const made: T[] = [];
  for (const result of await Promise.all(requests)) {
    if (!result.ok) return result;
    made.push(result.value);
  }
  return succeeded(made);
}

export async function settle(jobs: Queue, request: SkyRequest, air: readonly Air[], signal: AbortSignal, radiusPx: number, beside: boolean,
  preview: (record: VolumeBoundRecord) => void): Promise<Answer<RecordOfSky>> {
  const { seen } = request, radiusKm = air[0]!.radiusM / 1000;
  const plan = skyPlan(seen, radiusKm), shares = seen.sharp ? sharesOf(plan, skyPlan({ ...seen, sharp: 0 }, radiusKm)) : [];
  const ask = async (data: SkyRequest) => (await jobs.request<MadeSky>(skyJobs, 'sky', data, 'screen', signal, () => radiusPx)).result;
  if (!shares.length) return ask({ ...request, air });

  const key = jobKey(skyJobs, 'sky', request), traces: Traces[] = [];
  const wide = plan.fineWide, { hands } = jobs;
  const lay = async (share: number): Promise<Answer<RecordOfSky>> => {
    const work = <T extends object>(job: 'sky-footprint' | 'sky-trace' | 'sky-rows', data: Piece & { indices?: Float32Array; traces?: Traces[] }) =>
      jobs.request<Answer<T>>(skyJobs, job, data, 'screen', signal, () => radiusPx);
    const pages = pagesAt(plan, share);
    const parts = pages.flatMap((page, n) => ranges(page.size, hands).map(range => ({ n, key, air, seen, page, centre: along(seen, page.aheadKm, radiusKm), wide, range })));
    const cells = await together(parts.map(part => work<Float32Array>('sky-footprint', part)));
    if (!cells.ok) return cells;
    if (signal.aborted) return succeeded(undefined);
    const needed = untraced(cells.value, traces, wide);
    const added = await together(ranges(needed.length, hands).map(range =>
      work<Traces>('sky-trace', { ...parts[0]!, range, indices: needed.slice(range.first, range.end) })));
    if (!added.ok) return added;
    if (signal.aborted) return succeeded(undefined);
    traces.push(...added.value);
    const laid = await together(parts.map((part, i) =>
      work<Laid>('sky-rows', { ...part, traces: [forRows(cells.value[i]!, traces, wide)] })));
    if (!laid.ok) return laid;
    if (signal.aborted) return succeeded(undefined);
    const assembly = { flowKmH: laid.value[0]!.flowKmH,
      pages: pages.map(({ size }, n) => ({ size, bands: laid.value.filter((_, i): _ is Laid & SkyBand => parts[i]!.n === n) })) };
    return ask({ ...request, air, assembly, ...share < 1 && { share } });
  };
  // source: OURS, beside a sky that stands a quarter of the cells would be a step back
  for (const share of shares.slice(Number(beside && shares.length > 2), -1)) {
    const first = await lay(share);
    if (!first.ok || !first.value || signal.aborted) return first;
    preview(first.value);
  }
  return lay(1);
}
