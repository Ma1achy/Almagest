// source: cloud/living-places adea8756b living-ground/scenes.ts
import '../growth/flora';
import type { Site, Stem } from './place';
import { type Setup, scene } from './setup';
import { gentle } from './sites';
import type { Look } from '../growth/tree';
export const MEADOW = ['lawn', 'fescue', 'meadow', 'daisy', 'poppy', 'buttercup', 'parsley', 'clover', 'dandelion', 'thistle', 'lupin'], WOODS = ['fescue', 'bracken', 'fern', 'moss', 'bluebell', 'bramble', 'nettle', 'parsley', 'seedling', 'twigs', 'toadstool'];
const DRY = ['feathergrass', 'fescue'];
const autumnOf = (s: Stem): Look => { const q = (s.id >>> 9 & 255) / 255, base: Record<string, number> = { maple: 0.34, birch: 0.46, oak: 0.42, hazel: 0.45, willow: 0.35, cherry: 0.4 }, a = (base[s.S.name] ?? 0) + 0.22 * (q - 0.4); return { autumn: Math.round(Math.max(0, a) * 8) / 8, bare: s.S.name === 'birch' ? 0.3 : 0.12 }; };
export const VIEWS2: Record<string, () => Setup> = {
  wood: () => scene({ site: gentle(11, { T: 9.5, wet: 0.56, relief: 2.2, cover: 0.86 }), trees: ['oak', 'birch', 'maple'], bushes: ['hazel'], herbs: WOODS, eye: [0, 0], high: 1.6, to: [75, 3], reach: 170, herb: 45, stops: 0.8, view: { sun: [150, 47] } }),
  'wood-autumn': () => scene({ site: gentle(11, { T: 9.5, wet: 0.56, relief: 2.2, cover: 0.86 }), trees: ['oak', 'birch', 'maple'], bushes: ['hazel'], herbs: WOODS.filter(x => x !== 'bluebell' && x !== 'parsley'), looks: autumnOf, look: { autumn: 0.42 }, eye: [0, 0], high: 1.6, to: [75, 3], reach: 170, herb: 45, stops: 0.6, view: { sun: [150, 31], haze: 0.2 } }),
  meadow: () => scene({ site: gentle(23, { T: 12, wet: 0.5, relief: 2.6, cover: 0.85, open: 0.12, patch: 170 }), trees: ['oak', 'birch', 'willow'], bushes: ['hazel'], herbs: MEADOW, open: 38, eye: [6, -4], high: 0.62, to: [100, 2.5], reach: 420, herb: 80, stones: 0.04, view: { sun: [165, 34], fov: 60 } }),
  edge: () => scene({ site: gentle(37, { T: 9, wet: 0.52, relief: 3, cover: 0.9, open: 0.05, patch: 130 }), trees: ['oak', 'birch', 'spruce', 'maple'], bushes: ['hazel', 'gorse'], herbs: [...MEADOW, 'bracken', 'bramble', 'nettle', 'seedling'], open: 22, eye: [0, 0], high: 1.7, to: [60, 4], reach: 300, herb: 80, view: { sun: [200, 36] } }),
  'edge-autumn': () => scene({ site: gentle(37, { T: 9, wet: 0.52, relief: 3, cover: 0.9, open: 0.05, patch: 130 }), trees: ['oak', 'birch', 'spruce', 'maple'], bushes: ['hazel'], herbs: ['lawn', 'fescue', 'meadow', 'tussock', 'thistle', 'bracken', 'bramble', 'seedling'], looks: autumnOf, look: { autumn: 0.35 }, open: 22, eye: [0, 0], high: 1.7, to: [60, 4], reach: 300, herb: 80, view: { sun: [200, 26], haze: 0.2 } }),
  redwoods: () => scene({ site: gentle(51, { T: 13, wet: 0.82, relief: 2.5, cover: 0.8, open: 0.02, patch: 34 }), trees: ['redwood'], herbs: ['fern', 'moss', 'twigs', 'seedling', 'toadstool', 'fescue'], open: 6, eye: [0, 0], high: 1.65, to: [40, 13], reach: 190, herb: 45, more: 1.5, stops: 1.6, fov: 74, near: [13, 40, 90], view: { sun: [75, 50], haze: 0.30, airlit: 0.16 } }),
  savanna: () => scene({ site: gentle(63, { T: 25, wet: 0.18, relief: 2.5, cover: 0.42, open: 0.22, patch: 60 }), trees: ['acacia', 'baobab'], herbs: [...DRY, 'tussock'], open: 18, eye: [0, 0], high: 1.6, to: [30, 4], reach: 650, herb: 90, stones: 0.15, grass: [0.21, 0.155, 0.07], soil: [0.17, 0.095, 0.05], litter: 0, more: 2.6, view: { sun: [330, 17], haze: 0.22 } }),
  desert: () => scene({ site: gentle(77, { T: 18.5, wet: 0.115, relief: 2.6, cover: 0.40, open: 0.05, patch: 45, soil: 0.6 }), trees: ['joshua', 'saguaro'], bushes: ['sage'], herbs: ['agave', 'stonecrop', 'barrel', 'feathergrass'], open: 9, eye: [0, 0], high: 1.6, to: [65, 3], reach: 420, herb: 70, stones: 0.9, grass: null, soil: [0.27, 0.185, 0.115], litter: 0, view: { sun: [120, 24], haze: 0.09 } }),
  shore: () => scene({ site: gentle(85, { T: 26, wet: 0.8, relief: 1.6, cover: 0.75, water: -0.05, tilt: [0.0, 0.035, 0] }), trees: ['mangrove', 'palm'], herbs: ['sedge', 'fern'], eye: [0, -16], high: 1.7, to: [78, 4], reach: 160, herb: 60, soil: [0.13, 0.10, 0.07], litter: 0.4, body: [0.9, 0.42, 0.75], view: { sun: [205, 40], haze: 0.25 } }),
  alien: () => scene({ site: gentle(91, { T: 12, wet: 0.56, relief: 4, cover: 0.62, open: -0.1, patch: 120 }), trees: ['dusk-spire', 'dusk-parasol', 'dusk-weeper'], herbs: ['dusk-fern', 'fern', 'moss', 'sedge', 'stonecrop', 'reed', 'bracken'], open: 13, eye: [0, 0], high: 1.7, to: [55, 9], reach: 330, herb: 70, fov: 68, look: { star: 3150 }, place: { g: 0.45 }, soil: [0.12, 0.075, 0.055], view: { sun: [158, 24], thick: 1.5, haze: 0.16, sunr: 0.021, adapt: 0.45, cloud: 0.3 } }),
  heavy: () => scene({ site: gentle(97, { T: 12, wet: 0.5, relief: 3, cover: 0.7, open: -0.05, patch: 60 }), trees: ['heavy-dome', 'heavy-cone'], herbs: ['moss', 'stonecrop', 'lichen', 'fescue', 'clover'], open: 3.5, eye: [0, 0], high: 1.5, to: [50, 4], reach: 300, herb: 60, look: { star: 7200 }, place: { g: 2.1 }, stones: 0.7, view: { sun: [185, 38], thick: 1.6, haze: 0.1 } }),
};

// source: cloud/buildings 18d744f11 living-ground/scenes.ts
export function hillViews(site: () => Site) {
  const trees = ['oak', 'birch', 'maple', 'spruce', 'pine'];
  return {
    hillside: () => scene({
      site: site(), trees: [...trees], bushes: ['hazel'],
      herbs: ['fescue', 'bracken', 'fern', 'moss', 'twigs', 'seedling', 'heather', 'toadstool', 'lawn', 'meadow'],
      eye: [0, 0], open: 20, high: 9, to: [95, -3], reach: 1700, herb: 70, fov: 58,
      near: [20, 50, 120], view: { sun: [200, 33], haze: 0.10 },
    }),
    air: () => scene({
      site: site(), trees: [...trees], herbs: [], eye: [0, -600], high: 260, to: [95, -14], reach: 2600,
      herb: 0, fov: 60, near: [1, 60, 240, 900], stones: 0, litter: 0, view: { sun: [200, 36], haze: 0.10 },
    }),
  };
}
