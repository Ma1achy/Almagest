import { BoundedMap } from '../../core/memory/cache';
import type { StarQuestion, StarReading } from './addressed';

export interface StarNote { key: string; reading: StarReading }
// source: catalogueAges retains 64 stellar references per catalogue.
const readings = new BoundedMap<string, StarNote>(64);
export const questionKey = ({ seed, how, address, moment }: StarQuestion) => JSON.stringify([seed, how, address, String(moment)]);

export function starNote(ask: StarQuestion) { return readings.get(questionKey(ask)); }
export function rememberStar(note: StarNote) { readings.set(note.key, note); }
