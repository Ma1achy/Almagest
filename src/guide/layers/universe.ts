// source: kinds.json (search-snippet summaries)
import { broken } from '../../core/result';
import { READINGS, type Guide, type Line, type Page, type Reading, VERSION } from '../record';
import data from './kinds.json';

type Row = [id: string, name: string, group: string, hint: string, rule?: Partial<Page['rule']>, moment?: [string, string]];
const X = ['xray', 'visible', 'radio'], P = { across: 0, point: true };
const ROWS: Row[] = [
  ['red-dwarf', 'Red dwarf', 'Stars', 'The commonest stars are faint. Look near by.', P, ['flare', 'a flare']],
  ['sunlike-star', 'Sunlike star', 'Stars', 'A white light, neither great nor small.', P],
  ['white-star', 'White star', 'Stars', 'Hotter than the Sun, and not yet blue.', P],
  ['blue-giant', 'Blue giant', 'Stars', 'Look along the arms.', P],
  ['great-star', 'Great star', 'Stars', 'Few, short-lived, seen from very far.', P],
  ['red-giant', 'Red giant', 'Stars', 'An old star, swollen.', P],
  ['red-supergiant', 'Red supergiant', 'Stars', 'Heavy, red, near its end.', P],
  ['brown-dwarf', 'Brown dwarf', 'Stars', 'Bring the infrared.', { across: 0, point: true, bands: ['infrared', 'visible'] }],
  ['white-dwarf', 'White dwarf', 'Stars', 'Very small and very hot.', P],
  ['neutron-star', 'Neutron star', 'Stars', 'What a great star may leave.', { across: 0, point: true, bands: X }],
  ['pulsar', 'Pulsar', 'Stars', 'It keeps time.', { across: 0, point: true, bands: X }],
  ['magnetar', 'Magnetar', 'Stars', 'Bring the X-rays.', { across: 0, point: true, bands: ['xray'] }, ['flare', 'a giant flare']],
  ['pulsating-star', 'Pulsating star', 'Stars', 'Take two pictures, some days apart.', P],
  ['young-star', 'Young star', 'Stars', 'Inside the dark clouds.', P],
  ['double-star', 'Double star', 'Stars', 'Not every point is one star.', P, ['eclipse', 'one star before the other']],
  ['touching-stars', 'Touching stars', 'Stars', 'Two that share a skin.', P],
  ['grand-spiral', 'Grand spiral', 'Galaxies', 'Two clean arms.'],
  ['barred-spiral', 'Barred spiral', 'Galaxies', 'Arms that begin at the ends of a bar.'],
  ['patchy-spiral', 'Patchy spiral', 'Galaxies', 'Arms in pieces.'],
  ['lens-galaxy', 'Lens galaxy', 'Galaxies', 'A disc without arms.'],
  ['elliptical', 'Elliptical galaxy', 'Galaxies', 'Smooth, yellow, old.'],
  ['irregular', 'Irregular galaxy', 'Galaxies', 'Small, and no shape in particular.'],
  ['dwarf-round', 'Round dwarf', 'Galaxies', 'So faint that one looks through it.'],
  ['ring-galaxy', 'Ring galaxy', 'Galaxies', 'Something went through the middle.'],
  ['edge-on', 'Galaxy edge-on', 'Galaxies', 'Go round to the side.'],
  ['merger', 'Merging galaxies', 'Galaxies', 'Two, about to be one.'],
  ['tidal-tail', 'Tidal tail', 'Galaxies', 'Follow what a meeting left behind.'],
  ['starburst', 'Starburst', 'Galaxies', 'Bring the infrared.'],
  ['active-nucleus', 'Active nucleus', 'Galaxies', 'A centre brighter than it should be.'],
  ['faint-giant', 'Faint giant', 'Galaxies', 'Very large, hardly there.'],
  ['glowing-nebula', 'Glowing nebula', 'Gas and dust', 'Red light along the arms.'],
  ['dark-nebula', 'Dark nebula', 'Gas and dust', 'A place with too few stars.'],
  ['reflection-nebula', 'Reflection nebula', 'Gas and dust', 'Blue, beside a star.'],
  ['planetary-nebula', 'Planetary nebula', 'Gas and dust', 'A small round light, with a hot star inside.'],
  ['supernova-remnant', 'Supernova remnant', 'Gas and dust', 'Threads, moving outwards.'],
  ['pulsar-wind', 'Pulsar wind nebula', 'Gas and dust', 'A blue haze round something small.'],
  ['pillars', 'Pillars', 'Gas and dust', 'At the edge of a glowing nebula.'],
  ['bubble', 'Wind bubble', 'Gas and dust', 'Round one hot star.'],
  ['bow-shock', 'Bow shock', 'Gas and dust', 'Ahead of a star in a hurry.', { bands: ['infrared', 'visible'] }],
  ['young-jet', 'Jet of a young star', 'Gas and dust', 'Two ways out of a dark cloud.'],
  ['open-cluster', 'Open cluster', 'Crowds', 'Stars that were born together.'],
  ['globular-cluster', 'Globular cluster', 'Crowds', 'Above and below the disc.'],
  ['young-group', 'Young group', 'Crowds', 'Blue stars, already parting.'],
  ['galaxy-group', 'Group of galaxies', 'Crowds', 'Few galaxies are alone.'],
  ['galaxy-cluster', 'Cluster of galaxies', 'Crowds', 'Where the threads of the web cross.'],
  ['void', 'Void', 'Crowds', 'Go where nothing is.', { across: 0.3 }],
  ['black-hole', 'Black hole', 'Dark and bent', 'A star that goes round nothing.'],
  ['black-hole-disc', 'Disc of a black hole', 'Dark and bent', 'Hot gas, going down.'],
  ['giant-black-hole', 'Giant black hole', 'Dark and bent', 'In the middle of nearly every large galaxy.'],
  ['long-jet', 'Long jet', 'Dark and bent', 'Bring the radio.', { bands: ['radio', 'visible', 'xray'] }],
  ['quasar', 'Quasar', 'Dark and bent', 'It looks like a star. It is not.', P],
  ['einstein-ring', 'Einstein ring', 'Dark and bent', 'Two galaxies, exactly in line.', { across: 0.02 }],
  ['arc', 'Lensed arc', 'Dark and bent', 'Behind a cluster of galaxies.'],
  ['microlensing', 'Microlensing', 'Dark and bent', 'A star that brightens once.', { across: 0, point: true, doing: 'lensed' }, ['planet spike', 'a planet beside the lens']],
  ['supernova', 'Supernova', 'Moments', 'A new star in a galaxy you know.', { ...P, doing: 'supernova' }, ['peak', 'at its brightest']],
  ['nova', 'Nova', 'Moments', 'An old star, bright again.', { ...P, doing: 'nova' }, ['peak', 'at its brightest']],
  ['flare', 'Flare', 'Moments', 'Watch the dark spots.', { across: 0, point: true, doing: 'flare' }, ['peak', 'at its brightest']],
  ['eclipse', 'Total eclipse', 'Moments', 'Stand in the shadow of a moon.', { across: 0.02, doing: 'total eclipse' }, ['last light', 'the last or first light at the edge']],
  ['ring-eclipse', 'Ring eclipse', 'Moments', 'A moon a little too small.', { across: 0.02, doing: 'ring eclipse' }, ['middle', 'the ring closed']],
  ['transit', 'Transit', 'Moments', 'A black dot on a sun.', { across: 0.004, doing: 'transit' }, ['edge', 'touching the edge']],
  ['aurora', 'Aurora', 'Moments', 'Near a pole, at night.', { across: 0.1 }, ['storm', 'in a magnetic storm']],
  ['comet', 'Comet', 'Moments', 'Ice, come in from the cold.'],
  ['meteor-shower', 'Meteor shower', 'Moments', 'Lie on your back, after midnight.', { across: 0.1 }],
  ['ring-shadow', 'Shadow of rings', 'Moments', 'Dark lines on a ringed world.', undefined, ['equinox', 'at equinox']],
  ['first-galaxies', 'First galaxies', 'First light', 'As far as there are galaxies.', { across: 0.004, bands: ['infrared'] }],
  ['redshift', 'Reddened galaxy', 'First light', 'Old light is red light.', { across: 0.004 }],
  ['background', 'Cosmic background', 'First light', 'It comes from every direction.', { across: 0.3, bands: ['radio'] }],
];

const READING_SET: ReadonlySet<string> = new Set(READINGS);
const isReading = (value: string): value is Reading => READING_SET.has(value);
const FACTS = new Map<string, readonly Line[]>(
  Object.entries(data).map(([id, rows]) => [
    id,
    rows.map(row => {
      const [needs, text, source] = row;
      if (row.length !== 3 || !needs || !isReading(needs) || text === undefined || source === undefined) {
        broken(`Invalid kind fact row for ${id}`, RangeError);
      }
      return { needs, text, source };
    }),
  ]),
);

export const KINDS = ROWS.map(r => r[0]);
export function universeGuide(): Guide {
  const pages = ROWS.map(([id, name, group, hint, rule, moment], i): Page => {
    const lines = FACTS.get(id);
    if (!lines) broken(`Missing kind facts for ${id}`, RangeError);
    return {
      id: `u/${id}`,
      layer: 'universe',
      kind: 'kind',
      group,
      name,
      truth: 'known',
      facts: [],
      lines: [...lines],
      rule: { across: 0.05, ...rule },
      ...(moment && { moment: { doing: moment[0], say: moment[1] } }),
      hints: [hint],
      seed: { hi: 0x9a1de, lo: i + 1 },
    };
  });
  return { id: 'u', layer: 'universe', title: 'The universe', version: VERSION, seed: { hi: 0x9a1de, lo: 0 }, pages };
}
export const FAMILY_KIND: Readonly<Record<string, string>> = {
  'great star': 'great-star',
  'blue giant': 'blue-giant',
  giant: 'red-giant',
  'white star': 'white-star',
  'sunlike star': 'sunlike-star',
  'red dwarf': 'red-dwarf',
  'brown dwarf': 'brown-dwarf',
  'black hole': 'black-hole',
  'neutron star': 'neutron-star',
  'white dwarf': 'white-dwarf',
  'open cluster': 'open-cluster',
  'globular cluster': 'globular-cluster',
  'glowing nebula': 'glowing-nebula',
  'planetary nebula': 'planetary-nebula',
  'supernova remnant': 'supernova-remnant',
  'dark nebula': 'dark-nebula',
};
