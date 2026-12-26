/** The skies as records: air from air.ts, and what a camera needs to see. A new world is a new record; nothing below names a creature. Run it to print them for sky.py.
 *  Deck: substance (sky.py STUFF), base in bar, optical depth, thickness as a share of the scale height, warming on condensing (K, sets how lumpy it is), drop radius um, dye amounts. */
export interface DeckRec { stuff: string; p: number; tau: number; h: number; warm: number; r: number; /** absorption by pigment, imaginary index at .40 .52 .69 um */ ink: [number, number, number] }
export interface Sky { air: string; R: number; mix: Record<string, number>; star: [number, number, number]; decks: DeckRec[]; haze: { tau: number; red: number; p: [number, number]; r: number }; pTop: number; tMin: number; pMax: number; /** pigments of the drifting haze of life and its strength */ bloom: Record<string, number>; /** 0 the eye takes the star's colour for white, 1 a daylight film */ film: number; note: string }
export const SKIES: Record<string, Sky> = {
  ambergate: { air: 'wetVenus', R: 5900, mix: { CO2: .9, N2: .1 }, star: [5600, .95, .78], pTop: 1e-4, tMin: 215, pMax: 12, haze: { tau: .55, red: 2.6, p: [.25, .01], r: .3 }, bloom: { rust: .8, sulphur: 1. }, film: .7, note: 'acid cloud thinned by water',
    decks: [{ stuff: 'acid', p: .32, tau: 7, h: .42, warm: .9, r: 1.6, ink: [9e-4, 1.6e-4, 2e-5] }, { stuff: 'acid', p: 1.35, tau: 16, h: .5, warm: 2.6, r: 3.5, ink: [6e-4, 1.4e-4, 2e-5] }] },
  rubicel: { air: 'neptunian', R: 15300, mix: { H2: .8, He: .14, H2O: .05, CH4: .01 }, star: [3500, .42, .16], pTop: 2e-5, tMin: 190, pMax: 40, haze: { tau: .35, red: .9, p: [.12, .004], r: .25 }, bloom: { retinal: 1., melanin: .25 }, film: .55, note: 'water cloud in hydrogen under a red dwarf',
    decks: [{ stuff: 'H2O', p: .30, tau: 3, h: .3, warm: 1.2, r: 9, ink: [0, 0, 0] }, { stuff: 'H2O', p: 1.7, tau: 24, h: .55, warm: 5.5, r: 12, ink: [0, 0, 0] }] },
  fairlead: { air: 'thick', R: 4300, mix: { N2: .82, CO2: .1, O2: .08 }, star: [5400, .9, 1.02], pTop: 5e-4, tMin: 175, pMax: 4, haze: { tau: .03, red: .15, p: [3.5, .8], r: .3 }, bloom: { chlorin: 1., carotene: .5 }, film: .8, note: 'four bar of air on a small rock; sea far below, never reached',
    decks: [{ stuff: 'H2O', p: .7, tau: 1.4, h: .22, warm: .8, r: 12, ink: [0, 0, 0] }, { stuff: 'H2O', p: 2.6, tau: 24, h: .42, warm: 4.5, r: 11, ink: [0, 0, 0] }] },
  ember: { air: 'dwarf', R: 68000, mix: { H2: .864, He: .136 }, star: [3000, .1, 1e4], pTop: 2e-4, tMin: 90, pMax: 60, haze: { tau: .05, red: .5, p: [.5, .05], r: .2 }, bloom: { retinal: 1. }, film: 0, note: 'no star; lightning and own light only',
    decks: [{ stuff: 'NH3', p: .45, tau: 4, h: .4, warm: .6, r: 6, ink: [0, 0, 0] }, { stuff: 'H2O', p: 4.4, tau: 30, h: .55, warm: 3.2, r: 14, ink: [0, 0, 0] }] },
};
/** The Jupiter-like world keeps giant-descent's own measured model (`jupiter`), under our clouds. */
export const GIANT = { tarn: { base: 'jupiter', bloom: { rust: .7, carotene: .5 }, film: .7, air: 'jovian' } };
/** Taken share by wavelength, .40 .44 .48 .52 .56 .60 .64 .69 um, highest 1. Shapes after published spectra, typed from memory (PRIOR). */
export const PIGMENTS: Record<string, number[]> = {
  melanin: [1, .82, .68, .56, .47, .40, .34, .28], carotene: [.75, 1, .95, .35, .05, .01, 0, 0], retinal: [.2, .22, .38, .74, 1, .72, .24, .05], bilin: [.12, .06, .08, .22, .55, .95, .9, .2],
  chlorin: [.7, 1, .3, .07, .08, .15, .35, .95], rust: [1, .72, .46, .5, .55, .28, .1, .06], sulphur: [1, .5, .12, .03, .01, 0, 0, 0], soot: [1, .95, .92, .9, .88, .86, .85, .84], none: [0, 0, 0, 0, 0, 0, 0, 0],
};
/** Own light, by colour. Blue-green after sea luciferins; amber and rose OURS. */
export const LAMPS: Record<string, number[]> = { cyan: [.15, .55, 1, .75, .35, .12, .04, .01], green: [.02, .12, .5, 1, .8, .35, .12, .03], amber: [0, .01, .05, .2, .7, 1, .75, .35], rose: [.25, .2, .08, .05, .15, .6, 1, .8], violet: [1, .8, .35, .08, .03, .02, .05, .1] };
export const mixInk = (o: Record<string, number>): number[] => Array.from({ length: 8 }, (_, b) => Object.entries(o).reduce((s, [k, v]) => { const p = PIGMENTS[k]; if (!p) throw Error('no pigment ' + k); return s + v * p[b]!; }, 0));
