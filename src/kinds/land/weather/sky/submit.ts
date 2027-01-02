import { failed, succeeded } from '../../../../core/result';
import { finerPage, residentSky } from '../../../../engine/render/volume/clouds/resident';
import type { VolumeBoundRecord } from '../../../../engine/render/volume/march/layout';
import type { Chip } from '../../../../engine/run/jobs/chip';
import type { Jobs } from '../../../../engine/run/jobs/queue';
import { arraysOf } from '../../../../engine/run/memory/buffers';
import type { Answer } from '../../../../universe/address/faces';
import type { SkyView } from '../columns/order';
import { skyJobs, type MadeInputs, type SkyRequest } from './jobs';

export type SkyChip = Pick<Chip, 'laySky' | 'releaseSky'>;

export function skySubmissions(jobs: Pick<Jobs, 'request'>) {
  const finished = new Map<number, SkyChip>();
  return {
    retain(records: Iterable<VolumeBoundRecord | undefined>) {
      if (!finished.size) return;
      const used = new Set<number>();
      for (const record of records) for (const range of record?.resident ?? []) used.add(range.id);
      for (const [id, chip] of finished) if (!used.has(id)) {
        chip.releaseSky(id);
        finished.delete(id);
      }
    },
    async lay(chip: SkyChip, request: SkyRequest, radiusPx: number, view: SkyView, signal: AbortSignal,
      before: VolumeBoundRecord | undefined, show: (record: VolumeBoundRecord) => void): Promise<Answer<VolumeBoundRecord | undefined>> {
      const made = await jobs.request<MadeInputs>(skyJobs, 'sky-inputs', request, 'screen', signal, () => radiusPx);
      if (made.hand) return made.result;
      if (!made.result.ok) return made.result;
      const input = made.result.value;
      if (!input || signal.aborted) return succeeded(undefined);
      const move = arraysOf([input.fine, input.land, input.windows, input.parts]);
      const beside = before?.resident?.map(range => range.id);
      const { id, result } = await chip.laySky({ input, view, beside }, move, signal, (id, index) => {
        if (signal.aborted || !before) return;
        const preview = finerPage(before, residentSky(input, id), index);
        if (preview) show(preview);
      });
      finished.set(id, chip);
      if (!result.ok) return failed({ kind: 'not-loaded', face: 'clouds', why: result.error.why });
      return succeeded(residentSky(input, id));
    },
  };
}
