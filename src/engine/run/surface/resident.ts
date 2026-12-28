import type { Moment } from '../../../universe/time/clock';
import type { Entry } from '../things/items';
import type { Made } from '../../../makers/shared/records/things';

export interface Resident { entry: Entry; slot: number; rowAt: number; piecesAt: number; pieces: number; pieceWords: number; jointsAt: number; joints: number; bands: string; moment: Moment; last: number; size: number; serial: number }
export interface MadeAt extends Pick<Made, 'parts' | 'regions' | 'error'> { words: number; wordsAt: number; index: number; indexAt: number; corners: number; last: number; size: number }
