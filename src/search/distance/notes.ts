import { BoundedMap } from '../../core/memory/cache';
import type { StarQuestion, StarReading } from './addressed';
import type { StarPlace } from '../../universe/address';
import type { Jobs } from '../../engine/run/jobs/queue';

export interface StarNote { key: string; reading: StarReading }
// source: catalogueAges retains 64 stellar references per catalogue.
export const STELLAR_REFERENCES = 64;
export const STAR_TOPIC = 'catalogue star';
const readings = new BoundedMap<string, StarNote>(STELLAR_REFERENCES);
export const questionKey = ({ seed, how, address, moment }: StarQuestion) => JSON.stringify([seed, how, address, String(moment)]);

export const referenceAt = (place: StarPlace, moment: StarQuestion['moment']) => place[0] === 0 ? moment : 0n;

export function starNote(ask: StarQuestion) { return readings.get(questionKey(ask)); }
export function rememberStar(note: StarNote, jobs?: Jobs) {
  readings.set(note.key, note);
  jobs?.know(STAR_TOPIC, note.key, note);
}
