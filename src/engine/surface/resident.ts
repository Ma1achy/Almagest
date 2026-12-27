import type { Moment } from '../../universe/clock';
import type { Entry } from '../items';
import type { Made } from '../kind';

export interface Resident { entry: Entry; slot: number; rowAt: number; piecesAt: number; pieces: number; pieceWords: number; jointsAt: number; joints: number; bands: string; moment: Moment; last: number; size: number; serial: number }
export interface MadeAt extends Pick<Made, 'parts' | 'regions' | 'error'> { words: number; wordsAt: number; index: number; indexAt: number; corners: number; last: number; size: number }
