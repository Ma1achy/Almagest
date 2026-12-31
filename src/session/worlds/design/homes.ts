import { homeLaws } from '../../../core/runtime/build';
import kept from './homes.gen.json';

const seeds: Readonly<Record<string, Readonly<Record<string, string>>>> = kept.seeds;
// source: OURS, a kept home counts only while the laws it was found by are those of this page
export const keptHome = (seed: number, wish: string): string | undefined => homeLaws(kept.laws) === kept.laws ? seeds[seed]?.[wish] : undefined;
