import type { UniverseSettings } from '../common';

export default {
  system: 'cosmos',
  laws: {
    // source: oldestStar (0.2 Gyr) and oxygen.ts (first oxygen 0.8 Gyr, people 3 Gyr).
    began: {
      order: 3, name: 'Age', unit: 'billion years', usual: 13.8, least: 1, most: 13.8, step: .2,
      none: ageGyr => {
        const oldest = ageGyr - .2;
        if (oldest <= .8) return 'Too young for land plants or peoples';
        return oldest <= 3 ? 'Too young for peoples' : null;
      },
    },
  },
} satisfies UniverseSettings;
