import type { UniverseSettings } from '../../../../universe/common';

export default {
  system: 'galaxy-laws',
  laws: {
    // source: ratios of the census and system laws. The ranges are choices for the controls.
    mergers: { order: 4, name: 'Mergers', unit: 'times ours', usual: 1, least: 0, most: 2, step: .05, none: () => null },
    gas: { order: 5, name: 'Cold gas', unit: 'times ours', usual: 1, least: .25, most: 2, step: .05, none: () => null },
    cooling: { order: 6, name: 'Cooling limit', unit: 'times ours', usual: 1, least: .25, most: 2, step: .05, none: () => null },
  },
} satisfies UniverseSettings;
