import * as det from '../../../core/math/det';
import { JET } from '../../../universe/births/infall';

export interface SlowWinds { readonly oxygenSuns: number; readonly hydrogenSuns: number }

// source: Hartmann 1998, gas that falls from some five radii keeps .8 of G M / R a kilogram
const KEPT = .8;
// source: births/infall.ts jetStateAt read backwards; mass and radius of the star fall out, for its jet leaves by the same G M / R
export const takenSunsOf = (jetLineSuns: number): number => KEPT * jetLineSuns / (JET.shines * JET.takes * JET.speed * JET.speed);

// source: arXiv:1608.06992 eq. 4 for [O I]; arXiv:2410.18033, .5 to 2 e-6 suns in H2 at 2.12 um from discs that take in some 1e-8 suns a year, here with its S(9) line
export const slowWinds = (jetLineSuns: number, cone = true): SlowWinds => ({ oxygenSuns: det.pow(Math.min(takenSunsOf(jetLineSuns), 1), .65) * det.pow(10, -3.84), hydrogenSuns: cone ? 1.5e-6 : 0 });
