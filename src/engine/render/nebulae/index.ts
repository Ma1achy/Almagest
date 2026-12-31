import latticeWgsl from '../../../core/random/lattice.wgsl?raw';
import rayStepWgsl from '../../../core/math/integration/ray-step.wgsl?raw';
import debrisSrc from './shaders/debris.wgsl?raw';
import gasSrc from './planetary/gas.wgsl?raw';
import planetarySrc from './planetary/pass.wgsl?raw';
import { debris } from './debris/map';
import { planetary, PLANETARY_SEEDS, type PlanetarySeed } from './planetary/map';
import noiseSrc from '../shaders/star-noise.wgsl?raw';
import netSrc from './net/pass.wgsl?raw';
import { net } from './net/channels';
import edgeSrc from './edge/pass.wgsl?raw';
import { edge } from './edge/planes';
import type { StudyBuild, StudyKind } from './types';

interface Study { name: string; make: () => StudyBuild }
const ONES = {
  cassiopeia: { name: 'Remnant of a stripped star, 340 years', make: () => debris('cassiopeia') },
  old_cc: { name: 'Remnant of a massive star, 2500 years', make: () => debris('old_cc') },
  tycho: { name: 'Remnant of a white dwarf, 430 years', make: () => debris('tycho') },
  old_ia: { name: 'Remnant of a white dwarf, 2200 years', make: () => debris('old_ia') },
  'pulsar-middle': { name: 'Pulsar nebula, middle age', make: () => net('middle') },
  'pulsar-late': { name: 'Pulsar nebula, late', make: () => net('late') },
  'pulsar-wind': { name: 'Pulsar nebula with the glow of its wind', make: () => net('late', true) },
  'cloud-edge': { name: 'Edge of a cloud lit by a hot star', make: edge },
} as const satisfies Record<string, Study>;
type PlanetaryId = `planetary-${PlanetarySeed}`;
// source: planetary.json (first 24 seeds)
const PLANETARY = Object.fromEntries(PLANETARY_SEEDS.map(n => [`planetary-${n}`, { name: `Planetary nebula ${n}`, make: () => planetary(n) }])) as Record<PlanetaryId, Study>;
export type StudyId = keyof typeof ONES | PlanetaryId;
export const STUDIES: Readonly<Record<StudyId, Study>> = { ...ONES, ...PLANETARY };
export const isStudy = (id: string): id is StudyId => Object.hasOwn(STUDIES, id);
export const studyBuild = (id: StudyId): StudyBuild => STUDIES[id].make();
const SOURCES: Record<StudyKind, string> = { debris: debrisSrc, planetary: `${gasSrc}\n${rayStepWgsl}\n${planetarySrc}`, net: `${noiseSrc}\n${netSrc}`, edge: edgeSrc };
export const studySource = (kind: StudyKind): string => kind === 'edge' ? SOURCES[kind] : latticeWgsl + SOURCES[kind];
