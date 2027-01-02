import { byName, draw } from '../../../core/random/chain';
import type { Recipe } from '../../shared/records/form';
import type { Carrier, Deck, HabitatBase } from './design';

// source: enclosure workshop designs. Dimensions, ranges, load sections, gauges, renewal intervals and operating limits are design choices in SI.
const deck: Deck = { shape: 'dome', lengthM: 96, widthM: 48, heightM: 6, copies: 1 };
const skin = { stuff: 'aluminium', wallM: 0.008, bayM: 4 };
const hull = { stuff: 'steel', wallM: 0.12, bayM: 3 };
const roof = { thicknessM: 6, spanM: 18, stuff: 'granite' };
const ground: Carrier = { kind: 'ground', sectionM2: 200 };
const free: Carrier = { kind: 'orbit', lane: 'free', lifts: 0 };
const stellar: Carrier = { ...free, lane: 'star' };
const float: Carrier = { kind: 'float', centreM: 3, keelM: 8, drift: false };
const lift: Carrier = { kind: 'lift', filling: 'breath', reachM: 400, skinKgM2: 0.25 };
const bed: Carrier = { kind: 'bed', anchorM2: 600, vent: false };
const cave: Deck = { ...deck, shape: 'cavern' };
const balloon: Deck = { ...deck, shape: 'balloon' };
const boat: Deck = { ...deck, shape: 'sea-hull' };
const hoop: Deck = { ...deck, shape: 'ring', radiusM: 600 };
const band: Deck = { ...hoop, followsOrbit: true };
const drum: Deck = { ...hoop, shape: 'cylinder', widthM: 800 };
const mill = { ...drum, radiusM: 90, widthM: 120 };
const stock = {
  deck, skin, carrier: ground, source: 'grid', collector: 'glass', arrangement: 'street',
  range: [0.75, 1.25], serviceYears: 100, site: 'land',
} as const;
const clouds = { ...stock, site: 'sky', deck: balloon, carrier: lift } as const;
const sea = { ...stock, site: 'sea', deck: boat, carrier: float } as const;
const deep = { ...sea, carrier: bed, skin: hull, collector: 'lamps' } as const;
const hollow = { ...stock, roof, deck: cave, collector: 'lamps' } as const;
const rock = { ...hollow, site: 'rock' } as const;
const space = { ...stock, site: 'space', carrier: free, collector: 'mirror' } as const;
const orbit = { ...space, deck: hoop } as const;
const grown = { ...stock, arrangement: 'body', imagined: true } as const;

export const habitatBases: readonly HabitatBase[] = [
  { ...clouds, id: 'air-garden', name: 'Air garden', reason: 'Breathing gas displaces the denser carbon dioxide.' },
  { ...clouds, id: 'cold-sail', name: 'Cold sail', reason: 'Hydrogen carries warm rooms through cold nitrogen.', carrier: { ...lift, filling: 'hydrogen' } },
  { ...clouds, id: 'hot-cell', name: 'Hot cell', reason: 'Burners expand the surrounding light gas.', carrier: { ...lift, filling: 'heated' } },
  { ...clouds, id: 'empty-cell', name: 'Empty cell', reason: 'A rigid cell displaces gas without carrying a filling.', carrier: { ...lift, filling: 'vacuum' } },
  { ...sea, id: 'tide-port', name: 'Tide port', reason: 'A moored hull rises with the tide.' },
  { ...sea, id: 'current-raft', name: 'Current raft', reason: 'Current carries a shallow pontoon.', carrier: { ...float, drift: true } },
  { ...sea, id: 'spar', name: 'Spar town', reason: 'Ballast holds a tall street upright.', deck: { ...boat, heightM: 48 }, carrier: { ...float, centreM: 16 }, arrangement: 'shaft' },
  { ...deep, id: 'shelf', name: 'Shelf vaults', reason: 'Cellular pressure hulls tie down to the seabed.' },
  { ...deep, id: 'spring', name: 'Spring town', reason: 'A hot spring powers the settlement.', source: 'vent', carrier: { ...bed, vent: true } },
  { ...deep, id: 'keel', name: 'Ice keel', reason: 'Cables carry the town under an ice lid.', carrier: { ...bed, kind: 'ice' } },
  { ...hollow, id: 'vault', name: 'Stone vault', reason: 'Pillars shorten the span of a natural cave.' },
  { ...hollow, id: 'gallery', name: 'Long gallery', reason: 'A narrow street follows a lava tube.', deck: { ...cave, lengthM: 540, widthM: 12 } },
  { ...hollow, id: 'ravine', name: 'Hanging street', reason: 'Hangers from a rock bridge clear the canyon floor.', carrier: { kind: 'roof', sectionM2: 12 }, collector: 'lens' },
  { ...hollow, id: 'deep-well', name: 'Deep well', reason: 'A vertical gallery reaches geothermal heat.', deck: { ...cave, heightM: 360 }, arrangement: 'shaft', source: 'vent' },
  { ...rock, id: 'quarry', name: 'Quarry', reason: 'Ore removal leaves a shielded volume for homes.' },
  { ...rock, id: 'mill', name: 'Turning mine', reason: 'A free inner drum spins inside the unturned mine.', deck: mill,
    carrier: { kind: 'ground', sectionM2: 2 * mill.radiusM * mill.widthM } },
  { ...rock, id: 'braid', name: 'Rubble braid', reason: 'Ties share the load between mined fragments.', deck: { ...cave, copies: 4 }, carrier: { kind: 'tether', sectionM2: 4 } },
  { ...orbit, id: 'barrel', name: 'Barrel', reason: 'A turning drum gives streets weight.', deck: drum },
  { ...orbit, id: 'wheel', name: 'Spoke town', reason: 'Spokes lead from a still hub to the inhabited rim.', deck: { ...hoop, shape: 'wheel' } },
  { ...orbit, id: 'twins', name: 'Twin drums', reason: 'Opposite turns cancel angular momentum.', deck: { ...drum, copies: 2 } },
  { ...space, id: 'shoal', name: 'Shoal', reason: 'Small pressure cells travel in company.', deck: { ...deck, copies: 32 }, arrangement: 'herd' },
  { ...orbit, id: 'rim', name: 'Free rim', reason: 'A closed circular street supplies centrifugal weight.' },
  { ...orbit, deck: band, id: 'girdle', name: 'Lift girdle', reason: 'Ground lifts meet a supported circumplanetary band.', carrier: { ...free, lane: 'synchronous', lifts: 4 } },
  { ...orbit, deck: band, id: 'day-band', name: 'Day band', reason: 'Pressure walls hold air along a stellar hoop.', carrier: stellar, source: 'light' },
  { ...space, id: 'plate', name: 'Sun plate', reason: 'A broad deck collects sunlight.', carrier: stellar, source: 'light' },
  { ...space, id: 'pearls', name: 'Light bubbles', reason: 'A lens shares light among pressure bubbles.', deck: { ...deck, copies: 8 }, carrier: stellar, collector: 'lens' },
  { ...space, id: 'summit', name: 'Lift summit', reason: 'A terminal turns with the ground.', carrier: { ...free, lane: 'synchronous', lifts: 1 } },
  { ...space, id: 'sling', name: 'Sling', reason: 'A cable carries the settlement below its anchor.', carrier: { kind: 'tether', sectionM2: 10 } },
  { ...space, id: 'ring-port', name: 'Ring port', reason: 'The port travels with the local ring particles.', carrier: { ...free, lane: 'debris' } },
  { ...stock, id: 'stride', name: 'Dawn walker', reason: 'Driven feet stay on the cool terminator.', carrier: { kind: 'leg', speedLimitMS: 2 } },
  { ...stock, id: 'roll', name: 'Dawn roller', reason: 'Wheels carry the town with first light.', carrier: { kind: 'wheel', speedLimitMS: 12 } },
  { ...space, id: 'dock', name: 'Second harbour', reason: 'An abandoned dock shelters new pressure cells.', site: 'salvage' },
  { ...space, id: 'hulk', requiresDrive: true, name: 'Hulk', reason: 'A dead drive leaves room for a town.', site: 'salvage', arrangement: 'shaft' },
  { ...space, id: 'passage', name: 'Long passage', reason: 'A sealed ship spends stored energy and reaction mass over a millennium.', source: 'stored', serviceYears: 1000, carrier: { kind: 'thrust', exhaustMS: 5e6, accelerationMS2: 0.00001 } },
  { ...grown, id: 'grove', name: 'Living rafters', reason: 'Grown trunks brace the roof.', grown: 'oak timber' },
  { ...sea, id: 'reef', name: 'Reef town', reason: 'A living reef builds a footing in shallow water.', grown: 'limestone', imagined: true, carrier: bed },
  { ...stock, id: 'rime', name: 'Rime', reason: 'Frozen water thickens an outer shield.', grown: 'clear ice' },
  { ...space, id: 'embers', illumination: 'cooling', name: 'Embers', reason: 'Mirrors gather light from a cooling dwarf.', source: 'light', carrier: stellar },
  { ...space, id: 'hearth', illumination: 'accretion', name: 'Dark hearth', reason: 'A lens gathers accretion light.', source: 'light', carrier: stellar, collector: 'lens' },
  { ...grown, id: 'organ', name: 'Walking organ', reason: 'One organism circulates supplies through its chambers.', grown: 'chitin' },
  { ...grown, id: 'comb', name: 'Comb', reason: 'A colony shares walls between brood cells.', arrangement: 'hive', grown: 'chitin' },
  { ...grown, id: 'pasture', name: 'Moving pasture', reason: 'Independent walking shelters graze together.', arrangement: 'herd', carrier: { kind: 'leg', speedLimitMS: 1 }, deck: { ...deck, copies: 16 } },
];

export function variant(original: HabitatBase, seed: number, donor?: HabitatBase, blend = 0) {
  const { widthM } = original.deck;
  const [small, large] = original.range;
  const own = byName(seed, 'community', original.id);
  const factor = small + (large - small) * draw(own, 'habitat.width');
  const width = widthM * factor;
  const variedM = donor ? width + (donor.deck.widthM - width) * blend : width;
  const deck = { ...original.deck, widthM: variedM };
  const base = { ...original, deck, skin: donor?.skin ?? original.skin, name: original.name + ' ' + own.toString(36) };
  const recipe: Recipe = {
    v: 1, base: original.id, numbers: { widthM: variedM }, choices: { skin: base.skin.stuff },
    lent: donor ? [{ slot: 'skin', from: donor.id, fromSlot: 'skin' }] : [],
    ...donor && { blended: { with: donor.id, share: blend } },
  };
  return { base, recipe };
}
