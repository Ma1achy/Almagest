import type { UniverseSettings } from '../../../universe/common';

export default {
  system: 'star-systems',
  laws: {
    planets: { order: 0, name: 'Planets', unit: 'times ours', usual: 1, least: 0, most: 2, step: .05, none: v => v === 0 ? 'No planets, so no life' : null },
    wet: { order: 1, name: 'Wet worlds', unit: 'times ours', usual: 1, least: 0, most: 1, step: .05, none: v => v === 0 ? 'No water near the stars, so no life there' : null },
    metals: { order: 2, name: 'Heavy elements', unit: 'powers of ten over ours', usual: 0, least: -1, most: .5, step: .05, none: () => null },
    // source: ratios of the census and system laws. The ranges are choices for the controls.
    giants: { order: 7, name: 'Gas giants', unit: 'times ours', usual: 1, least: 0, most: 2, step: .05, none: () => null },
    multiples: { order: 8, name: 'Star pairs', unit: 'times ours', usual: 1, least: 0, most: 2, step: .05, none: () => null },
  },
} satisfies UniverseSettings;
