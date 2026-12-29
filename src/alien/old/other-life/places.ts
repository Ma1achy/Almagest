// The old maker's own text (cloud/other-life 6fc4f4dc8, photoreal/tools/objects/other-life/places.ts). Do not edit; ask it from outside.
// Places that other life is offered. Numbers of a world and an hour; nothing here names a creature.
import type { Site } from './chem.ts';
export const SITES: Record<string, Site> = {
  /** Night side of a hot rocky world with a face to its star: basalt, lava, dry thin air with silane from melt on reduced crust. */ slag: { T: 520, swing: 40, p: 1.4, has: { silicone: 0.2, sulphur: 0.02 }, feeds: { redox: 9, heat: 40 }, g: 11.5 },
  /** Sulphur flats round vents, on a small moon wrung by tides. */ brim: { T: 372, swing: 60, p: 0.02, has: { sulphur: 0.6 }, feeds: { heat: 60, redox: 3 }, g: 2.4 },
  /** Cold iron plain with ammonia pools and standing thunder. */ clang: { T: 226, swing: 9, p: 2.6, has: { ammonia: 0.4 }, feeds: { field: 1.5, redox: 0.5 }, oxygen: 0.02, g: 7 },
  /** Shore of a methane sea. */ tallow: { T: 94, swing: 1.2, p: 1.5, has: { methane: 0.5, water: 0 }, feeds: { redox: 0.06, light: 0.4 }, g: 1.35 },
  /** Floor of a drained salt lake with warm brine under it. */ pan: { T: 318, swing: 14, p: 0.5, has: { brine: 0.3 }, feeds: { brine: 0.5, heat: 0.4, light: 200 }, g: 6 },
  /** Ninety kilometres up in the air of an Earth-like world, at dusk: the coldest layer, thin plasma, meteor dust. */ dusk: { T: 152, swing: 14, p: 1.6e-6, has: {}, feeds: { charge: 0.03 }, ions: 4e9, g: 9.5 },
  /** Deep warm air of a hidden world. */ press: { T: 352, swing: 6, p: 96, has: { carbonic: 1 }, feeds: { light: 30, redox: 4, heat: 2 }, g: 9 },
  /** Dead for every chemistry: airless, dry, far from ions and heat. */ cinder: { T: 210, swing: 90, p: 1e-15, has: {}, feeds: { light: 900 }, ions: 1e3, g: 1.6 },
  /** Dead for every chemistry: air, but nothing liquid and nothing to eat. */ husk: { T: 180, swing: 25, p: 0.02, has: {}, feeds: { light: 90 }, ions: 0, g: 3 },
  /** Earth, for comparison. */ earth: { T: 288, swing: 8, p: 1, has: { water: 0.7 }, feeds: { light: 240, redox: 1 }, steam: 0.015, oxygen: 0.21, ions: 0, g: 9.81 },
};
