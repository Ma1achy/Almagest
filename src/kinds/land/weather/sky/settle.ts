import { succeeded } from '../../../../core/result';
import type { VolumeBoundRecord } from '../../../../engine/render/volume/march/layout';
import { jobKey, type Jobs } from '../../../../engine/run/jobs/queue';
import type { Answer } from '../../../../universe/address/faces';
import { ranges } from './bands';
import { skyJobs, type MadeSky, type SkyRequest } from './jobs';
import type { Air, Laid, Piece } from './pieces';
import { skyPlan } from './plan';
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

export async function settle(jobs: Queue, request: SkyRequest, air: readonly Air[], signal: AbortSignal, radiusPx: number,
  preview: (record: VolumeBoundRecord) => void): Promise<Answer<RecordOfSky>> {
  const { seen } = request, radiusKm = air[0]!.radiusM / 1000;
  const plan = skyPlan(seen, radiusKm), [page] = plan.pages;
  const ask = async (data: SkyRequest) => (await jobs.request<MadeSky>(skyJobs, 'sky', data, 'screen', signal, () => radiusPx)).result;
  if (!seen.sharp || !page || plan.pages.length !== 1 || page.aheadKm || plan.depths.length || plan.heaps || plan.storms
    || page.size / 2 <= skyPlan({ ...seen, sharp: 0 }, radiusKm).pages[0]!.size) return ask({ ...request, air });

  const key = jobKey(skyJobs, 'sky', request), traces: Traces[] = [];
  const wide = plan.fineWide, hands = jobs.hands;
  const lay = async (size: number): Promise<Answer<RecordOfSky>> => {
    const base = { key, air, seen, page: { ...page, size }, wide };
    const work = <T extends object>(job: 'sky-footprint' | 'sky-trace' | 'sky-rows', data: Piece & { indices?: Float32Array; traces?: Traces[] }) =>
      jobs.request<Answer<T>>(skyJobs, job, data, 'screen', signal, () => radiusPx);
    const parts = ranges(size, hands).map(range => ({ ...base, range }));
    const cells = await together(parts.map(part => work<Float32Array>('sky-footprint', part)));
    if (!cells.ok) return cells;
    if (signal.aborted) return succeeded(undefined);
    const needed = untraced(cells.value, traces, wide);
    const added = await together(ranges(needed.length, hands).map(range =>
      work<Traces>('sky-trace', { ...base, range, indices: needed.slice(range.first, range.end) })));
    if (!added.ok) return added;
    if (signal.aborted) return succeeded(undefined);
    traces.push(...added.value);
    const laid = await together(parts.map((part, i) =>
      work<Laid>('sky-rows', { ...part, traces: [forRows(cells.value[i]!, traces, wide)] })));
    if (!laid.ok) return laid;
    if (signal.aborted) return succeeded(undefined);
    const assembly = { size, bands: laid.value, flowKmH: laid.value[0]!.flowKmH };
    const half = size < page.size;
    return ask({ ...request, air, assembly, ...half && { half: true } });
  };
  const first = await lay(page.size / 2);
  if (!first.ok || !first.value || signal.aborted) return first;
  preview(first.value);
  return lay(page.size);
}
