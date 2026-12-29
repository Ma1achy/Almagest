/** The studied nebulae: objects made and judged one by one on branches of their own, each as the engine draws it (README.md here). */
import debrisSrc from '../../shaders/photometric/study/debris.wgsl?raw';
import gasSrc from '../../shaders/photometric/study/planetary-gas.wgsl?raw';
import planetarySrc from '../../shaders/photometric/study/planetary.wgsl?raw';
import { debris } from './debris';
import { planetary, PLANETARY_SEEDS, type PlanetarySeed } from './planetary';
import noiseSrc from '../../shaders/photometric/body/star-noise.wgsl?raw';
import netSrc from '../../shaders/photometric/study/net.wgsl?raw';
import { net } from './net';
import edgeSrc from '../../shaders/photometric/study/edge.wgsl?raw';
import { edge } from './edge';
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
/** Every nebula whose picture the old program has measured (planetary.json): the first 24 seeds, which its sheet shows, and those of its close-ups. */
const PLANETARY = Object.fromEntries(PLANETARY_SEEDS.map(n => [`planetary-${n}`, { name: `Planetary nebula ${n}`, make: () => planetary(n) }])) as Record<PlanetaryId, Study>;
export type StudyId = keyof typeof ONES | PlanetaryId;
export const STUDIES: Readonly<Record<StudyId, Study>> = { ...ONES, ...PLANETARY };
export const isStudy = (id: string): id is StudyId => Object.hasOwn(STUDIES, id);
export const studyBuild = (id: StudyId): StudyBuild => STUDIES[id].make();
const SOURCES: Record<StudyKind, string> = { debris: debrisSrc, planetary: `${gasSrc}\n${planetarySrc}`, net: `${noiseSrc}\n${netSrc}`, edge: edgeSrc };
export const studySource = (kind: StudyKind): string => SOURCES[kind];
