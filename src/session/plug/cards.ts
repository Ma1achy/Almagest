import { plugCards } from '../../core/plugs/cards';
import { universeSettings } from '../../universe/common';
import type { Plug, VerbAsk, VerbCard } from './contract';

interface ArgumentCheck {
  holds(ask: Pick<VerbAsk, 'args' | 'flags'>): boolean;
  readonly say: string;
}

interface ToolVerbCard extends VerbCard {
  readonly checks?: readonly ArgumentCheck[];
}

export interface DoctorLine {
  readonly of: string;
  readonly state: 'healthy' | 'late' | 'fails';
  readonly says: string;
  readonly next?: string;
}

export interface ToolPlug extends Plug {
  readonly verbs?: readonly ToolVerbCard[];
  doctor?(ask: Pick<VerbAsk, 'seed' | 'address' | 'moment' | 'how'>): DoctorLine | undefined;
}

export const plugs: readonly ToolPlug[] = (plugCards as readonly ToolPlug[]).map(card => {
  const settings = universeSettings.find(s => s.system === card.id);
  return settings ? { ...card, laws: settings.laws } : card;
});
