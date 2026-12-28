import { plugCards } from '../../core/plugs/cards';
import { universeSettings } from '../../universe/common';
import type { Plug } from './contract';

export const plugs: readonly Plug[] = (plugCards as readonly Plug[]).map(card => {
  const settings = universeSettings.find(s => s.system === card.id);
  return settings ? { ...card, laws: settings.laws } : card;
});
