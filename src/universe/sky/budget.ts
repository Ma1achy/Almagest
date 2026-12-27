import { ENTRY_BYTES } from '../interface';
import { SKY_ROOM } from './index';

// source: FarEntries, 64-byte record plus name, light, rank, eta, address, offset and velocity.
export const LIST_BYTES = ENTRY_BYTES + 8 + 32 + 4 + 8 + 28 + 24 + 12;
export interface SkySettings { skyBudgetBytes?: number; skyBudgetMs?: number }
export function skyBudget(settings: SkySettings) {
  const bytes = Math.floor(settings.skyBudgetBytes ?? SKY_ROOM);
  const ms = settings.skyBudgetMs ?? 0;
  return { bytes: Math.max(0, bytes), ms: ms > 0 ? ms : Infinity };
}
