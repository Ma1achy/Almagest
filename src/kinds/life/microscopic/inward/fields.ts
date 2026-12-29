import { texelM } from '../../../../core/math/geometry/cube';
import { succeeded } from '../../../../core/result';
import type { Answer, FaceName, PlaceAsked, Take } from '../../../../universe/address/faces';

interface InwardFieldSite {
  body(): { readonly radius: number } | undefined;
  readonly point: { readonly dir?: readonly [number, number, number]; readonly groundLevel?: number };
}

type FieldSample = (site: InwardFieldSite) => number | string | null | undefined;

interface InwardFieldDef {
  readonly id: string;
  readonly name: string;
  readonly unit: string;
  readonly scale: 'ground' | 'things';
  readonly family: 'physics';
  readonly range: 'sample';
  readonly colour: 'linear' | 'powers of ten';
  readonly shape: 'ground';
  readonly finest: string;
  readonly cost: string;
  readonly state: 'used';
  readonly source: string;
  readonly reads: readonly string[];
  readonly faces: readonly FaceName[];
  readonly from: (asked: PlaceAsked, take: Take) => Promise<Answer<FieldSample>>;
}

function sampleFromInward(
  pick: (reading: { readonly step: string; readonly sizeM: number; readonly temperatureK: number; readonly motion: { readonly diffusionM2S: number } }) => number | string,
): (asked: PlaceAsked, take: Take) => Promise<Answer<FieldSample>> {
  return async (asked, take) => {
    const face = await take('inward');
    if (!face.ok) return face;
    const opened = await face.value.of(asked);
    if (!opened.ok) return opened;
    return succeeded((site: InwardFieldSite) => {
      const world = site.body();
      const dir = site.point.dir;
      if (!world || !dir) return undefined;
      const cellM = site.point.groundLevel !== undefined ? texelM(world.radius, site.point.groundLevel) : 1e-3;
      const sampled = opened.value.at({ direction: [dir[0], dir[1], dir[2]], cellM });
      return sampled.ok ? pick(sampled.value) : undefined;
    });
  };
}

export const inwardFields: readonly InwardFieldDef[] = [
  {
    id: 'ground.inwardStep',
    name: 'Inward ladder step',
    unit: 'step',
    scale: 'ground',
    family: 'physics',
    range: 'sample',
    colour: 'linear',
    shape: 'ground',
    finest: 'nucleus (1 fm)',
    cost: 'one inward sample',
    source: 'Inward matter ladder (substances, minerals, life)',
    reads: ['inward'],
    faces: ['inward'],
    state: 'used',
    from: sampleFromInward(reading => reading.step),
  },
  {
    id: 'ground.inwardGrainM',
    name: 'Inward feature size',
    unit: 'm',
    scale: 'ground',
    family: 'physics',
    range: 'sample',
    colour: 'powers of ten',
    shape: 'ground',
    finest: 'nucleus (1 fm)',
    cost: 'one inward sample',
    source: 'Inward matter ladder grain and crystal size',
    reads: ['inward'],
    faces: ['inward'],
    state: 'used',
    from: sampleFromInward(reading => reading.sizeM),
  },
  {
    id: 'things.inwardDiffusionM2S',
    name: 'Inward thermal diffusion',
    unit: 'm2/s',
    scale: 'things',
    family: 'physics',
    range: 'sample',
    colour: 'powers of ten',
    shape: 'ground',
    finest: 'atom',
    cost: 'one Stokes-Einstein evaluation',
    source: 'Stokes-Einstein diffusion D = k_B T / (6 pi eta r)',
    reads: ['inward'],
    faces: ['inward'],
    state: 'used',
    from: sampleFromInward(reading => reading.motion.diffusionM2S),
  },
  {
    id: 'things.inwardTemperatureK',
    name: 'Inward thermal warmth',
    unit: 'K',
    scale: 'things',
    family: 'physics',
    range: 'sample',
    colour: 'linear',
    shape: 'ground',
    finest: 'atom',
    cost: 'one inward sample',
    source: 'Local warmth driving Brownian and lattice motion',
    reads: ['inward'],
    faces: ['inward'],
    state: 'used',
    from: sampleFromInward(reading => reading.temperatureK),
  },
];
