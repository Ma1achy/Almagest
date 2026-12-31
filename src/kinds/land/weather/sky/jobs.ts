import type { Answer, UniverseAsked } from '../../../../universe/address/faces';
import type { Clouds, SkySeen } from '../../../../engine/render/volume/clouds/gives';
import type { VolumeBoundRecord } from '../../../../engine/render/volume/march/layout';
import { byName } from '../../../../core/random/chain';

export interface SkyRequest extends UniverseAsked {
  readonly address: string;
  readonly ticks: string;
  readonly revision: number;
  readonly seen: SkySeen;
}

export interface MadeSky { readonly result: Answer<VolumeBoundRecord | undefined> }

// source: measured in node on a shared 2.1 GHz server, 7 s for the first sky and some 90 s for the whole one
const skyPlan = { estimateMs: 15000, hungMs: 600000, keep: 'cloud-sky-1', sector: ({ address }: SkyRequest) => (byName(0, 'body', address) >>> 0) / 2 ** 32 };
export const skyJobs = { id: 'cloud-volumes', jobs: { sky: skyPlan } };

export function openSkyJob(cloudsFor: (request: SkyRequest) => Promise<Answer<Clouds>>) {
  return { ...skyPlan, async run(request: SkyRequest): Promise<MadeSky> {
    const clouds = await cloudsFor(request);
    if (!clouds.ok) return { result: clouds };
    return { result: clouds.value.sky ? clouds.value.sky(request.seen) : { ok: true, value: undefined } };
  } };
}
