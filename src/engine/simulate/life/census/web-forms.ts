import * as det from '../../../../core/math/det';
import { isTall } from '../../../../makers/life/biospheres';
import { isAnimal } from '../../../../makers/life/biospheres/fields';
import type { PlaceSpecies, PlaceWeb } from '../../../../makers/life/biospheres';
import type { SpeciesRecord } from '../../../../makers/life/biospheres';
import { livesIn } from '../../../../makers/life/biospheres/habitat/media';
import { smooth } from '../../../../makers/land/terrain/noise';
import type { CensusEntry, CrowdForm, CrowdGroup, CrowdMedium, Motion } from './form';
import { seasonOf, type Habit } from './season';

// source: PRIOR, how many stand together by the record's way of living, and across how much ground a drift of them runs
const COMPANY: Readonly<Record<SpeciesRecord['ways']['social'], number>> = { solitary: 1, pair: 2, group: 6, herd: 40, school: 300, colony: 40 };

const CLADE_GROUP: readonly (readonly [string, CrowdGroup])[] = [
  ['clade:fauna:arthropod', 'insect'], ['clade:fauna:arachnid', 'spider'], ['clade:fauna:reptile', 'reptile'], ['clade:fauna:dinosaur', 'reptile'], ['clade:fauna:amphibian', 'amphibian'],
  ['clade:sea:coral', 'reef'], ['clade:sea:algae', 'seaweed'], ['clade:sea:plankton', 'microbe'], ['clade:phototroph:mat', 'microbe'], ['clade:chemotroph:vent', 'microbe'],
  ['clade:decomposer:fungi', 'fungus'], ['clade:decomposer:microbe', 'microbe'], ['clade:flora:shrub', 'bush'], ['clade:flora:moss', 'moss'],
];

function groupOf(record: SpeciesRecord): CrowdGroup {
  const known = CLADE_GROUP.find(([clade]) => record.cladeId === clade);
  if (known) return known[1];
  if (record.role === 'producer') return isTall(record) ? 'tree' : livesIn(record.media, 'water') > 0.95 ? 'seaweed' : 'herb';
  if (record.role === 'decomposer') return 'fungus';
  return livesIn(record.media, 'water') > 0.95 ? 'swimmer' : 'beast';
}

function mediumOf(record: SpeciesRecord, still: boolean): CrowdMedium {
  if (livesIn(record.media, 'water') > 0.95) return still ? 'sea-floor' : 'water';
  if (record.media.feeds.air > 0.5) return 'air';
  return record.media.rests.burrow + record.media.feeds.burrow > 0.6 ? 'soil' : 'ground';
}

function motionOf(record: SpeciesRecord, medium: CrowdMedium): Motion {
  if (record.body.speedMS.value === 0) return record.ways.locomotion === 'drift' ? 'drifts' : 'rooted';
  if (medium === 'water') return 'swims';
  if (medium === 'air') return 'flies';
  return record.body.speedMS.value < 0.05 ? 'creeps' : 'walks';
}

export function formOfSpecies({ record, variant }: PlaceSpecies): CrowdForm {
  const still = record.body.speedMS.value === 0, medium = mediumOf(record, still && record.ways.locomotion !== 'drift');
  const heightM = record.body.heightM.value * variant.heightScale, widthM = Math.max(record.body.canopyRadiusM.value * 2, record.body.lengthM.value) * variant.heightScale;
  const generation = record.body.generationYr.value;
  const habit: Habit = record.role === 'producer' ? record.coat.tags.includes('deciduous') ? 'deciduous' : 'evergreen' : record.ways.seasonal === 'deciduous' ? 'active' : record.ways.seasonal;
  const group = groupOf(record);
  return {
    id: record.id, name: record.name, group, medium, motion: motionOf(record, medium), habit, heightM, widthM,
    company: COMPANY[record.ways.social],
    // source: PRIOR, a drift of trees runs over some tens of crowns, of a herd over its home range
    patchM: Math.max(20, still ? 25 * widthM : Math.sqrt(record.body.homeRangeM2.value)),
    // source: PRIOR, trees live some eight generations (Loehle 1988), other life some two
    lifeYr: Math.max(1, group === 'tree' ? 8 * generation : 2 * generation),
    // source: Harmon and others 1986, a fallen trunk is gone after some 0.3 to 1 year for each cm of it (PRIOR: 30 years for a 10 m tree)
    fallenYr: group === 'tree' || group === 'bush' ? 3 * heightM : 0,
  };
}

export function webEntries(web: PlaceWeb, yearPhase: number): CensusEntry[] {
  return web.species.map((species): CensusEntry => {
    const { record, needs } = species, form = formOfSpecies(species), dry = web.place.dry;
    const face = form.medium === 'water' || form.medium === 'sea-floor' ? web.place.wet ?? web.place.fresh ?? dry : dry ?? web.place.wet;
    const leaf = face ? seasonOf(form.habit, face, yearPhase) : { leaf: 1, turned: 0, growth: 1 };
    const awake = form.habit === 'dormant' && face ? smooth(-2, 10, face.meanWarmthC) * leaf.growth : 1;
    return {
      form, leaf, perM2: species.densityPerM2,
      cover: form.motion === 'rooted' && !isAnimal(record) ? Math.min(1, species.densityPerM2 * Math.PI * det.whole((form.widthM / 2), 2)) : 0,
      why: `fit ${needs.fit.toFixed(2)}, least by ${needs.limiting}${awake < 0.5 ? ', asleep for the cold' : ''}`,
    };
  });
}
