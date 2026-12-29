/**
 * The landscape pictures of cloud/cinematic-light (tools/objects/cinematic-light: photo.sh, shots.ts), each on the place it was taken at: its camera, its sun, how its haze lies, its broken cloud, how wet its rock is, and how it was printed.
 * A record is numbers only. Clouds go to the maker src/weather/heaps and are asked for by body/heaps.wgsl; heaps of the weather itself (src/weather) are to fill `Heaps` once they stand.
 */
import type { V3 } from '../../photometric/body/light';
import type { Maker } from '../makers';


/** Broken cloud as the maker takes it. `cover`: share of the sky; `loss`: light lost a metre in it; `flat`: 0 heaps, 1 a sheet with holes; `rain`: light lost a metre under its thickest parts. */
export interface Heaps { cover: number; baseKm: number; deepKm: number; wideKm: number; loss: number; seed: number; flat: number; rain: number;
  /** It is moved sideways until the sun is on the one place and off the other: x, y, height and radius, km. */ moment?: { sunny: readonly [number, number, number, number]; shaded: readonly [number, number, number, number] } }
/** Ways round are counted as each old program did: `compass` from the place's y towards x, else from x towards y. Degrees. */
export interface Picture { on: Maker; name: string; compass?: true;
  /** Of the look: way round, up, mm of a frame 36 wide. */ look: { az: number; el: number; lens: number; /** Where the eye stands instead of the place's own, m along its axes, and over the ground there. */ at?: readonly [number, number, number] };
  sun: readonly [az: number, el: number];
  /** Light lost a metre by haze where the eye stands, and how many km up it is a third (1/e) of that. */ haze: { loss: number; fallsKm: number };
  /** Height over the sea that the air of its picture had, km. */ altKm: number;
  heaps?: Heaps; /** Mean light of the sky with its clouds over that of a clear one, in red, green and blue, as the old program counted it. */ share?: V3; /** 0 to 1: rain has just passed. */ wet?: number;
  /** Low mist in place of the place's own: light lost a metre up to a level (on the place's heights, m), over how many m more it falls to 1/e; and how it drifts. */ fog?: readonly [loss: number, upTo: number, falls: number]; drift?: readonly [much: number, wideM: number];
  /** A moon in place of the sun, where `sun` says: half its width as an angle, radians, and what it sends back in red, green and blue. */ moon?: { half: number; sends: V3 };
  /** Its water is a lake's under a faint breeze, by the old maker's own small waves (body/heaps.wgsl, heaps_ripple). */ ripples?: true;
  /** Waves of a wind on its water (waves.ts): m/s, the way it blows, degrees, the longest, m; `still`: how much of the water the wind leaves alone, 0 to 1; `from`: where the place's middle lies on its maker's own land, m. */ waves?: { wind: number; dir: number; longest: number; still: number; from: readonly [number, number] };
  /** Its night has the old program's own stars, whose light is this share of the mean sky's: brighter than true ones beside such a moon. */ stars?: number;
  /** How much of its mist's light goes on ahead, 0 to 1. */ ahead?: number;
  /** Under trees: the share of the sky's light that reaches the air within 200 m. */ under?: number;
  /** Which of the two old programs drew it: they mix cloud and air in ways of their own (body/heaps.wgsl). */ by: 'photo-real' | 'living-ground';
  /** Stops over middle grey that the lit part is printed at. */ zone: number; film: 'cinematic-light' | 'cinematic-photo' }
export const PICTURES = {
  'wet-valley': { on: 'valley', name: 'Valley after rain', compass: true, look: { az: 5.7295780, el: 4.5, lens: 28 }, sun: [20, 12], haze: { loss: 5e-5, fallsKm: 1.3 }, altKm: 1.9, wet: 1, by: 'photo-real', zone: 0.6, film: 'cinematic-photo',
    heaps: { cover: 0.55, baseKm: 1.5, deepKm: 0.9, loss: 0.05, wideKm: 2.2, seed: 4, flat: 0.3, rain: 0 }, share: [0.8455, 0.6986, 0.5989] },
  // Cloud over all but the cliff. The lake's own look was 2 degrees up, and the picture's 5.5 more.
  'storm-lake': { on: 'mountain lake', name: 'Storm over the lake', compass: true, look: { az: 0, el: 7.5, lens: 35 }, sun: [250, 13], haze: { loss: 3e-5, fallsKm: 1.2 }, altKm: 1.1, ripples: true, by: 'photo-real', zone: 0.85, film: 'cinematic-photo',
    heaps: { cover: 0.8, baseKm: 1.5, deepKm: 0.9, loss: 0.05, wideKm: 2.6, seed: 14, flat: 0.5, rain: 0.0005, moment: { sunny: [0.9, 2.9, 0.9, 0.3], shaded: [0, 0.5, 0, 0.35] } }, share: [1.6, 1.1335, 0.8654] },
  // The moon has nearly three times its width, as the old program was told (`sunr`); its light is that of ours, by a darker face.
  'moon-bog': { on: 'bog', name: 'Bog by moonlight', look: { az: 66, el: -3, lens: 31, at: [1.68616, 2.19929, 1.3175] }, sun: [52, 12.5], moon: { half: 0.0125, sends: [0.0165, 0.0157, 0.0147] }, haze: { loss: 0.10 / 1300, fallsKm: 1.3 }, altKm: 0, fog: [0.006, 0.25, 0.8], drift: [0.9, 24], waves: { wind: 1, dir: 66, longest: 0.6, still: 0.7, from: [0, 0] }, stars: 0.35, by: 'living-ground', zone: 0.5, film: 'cinematic-light',
    heaps: { cover: 0.45, baseKm: 2.6, deepKm: 0.26, loss: 0.006, wideKm: 1.3, seed: 9, flat: 0.8, rain: 0, moment: { sunny: [0.03, 0.045, 0, 0.04], shaded: [0.9, 0.9, 0, 0.3] } } },
  'river-dusk': { on: 'l-river', name: 'River at dusk', look: { az: 60, el: -4, lens: 32, at: [0, 0, 2.54812] }, sun: [60, -0.6], haze: { loss: 0.2 / 1300, fallsKm: 1.3 }, altKm: 0, fog: [0.006, 0.2, 0.8], drift: [0.8, 18], waves: { wind: 0.8, dir: 40, longest: 0.8, still: 0.85, from: [-3, -9.5] }, by: 'living-ground', zone: 1.9, film: 'cinematic-light' },
  'dawn-meadow': { on: 'l-meadow', name: 'Meadow at dawn', look: { az: 78, el: 2, lens: 28, at: [0, 0, 1.4881] }, sun: [66, 15], haze: { loss: 0.15 / 1300, fallsKm: 1.3 }, altKm: 0, fog: [0.016, 1, 4], drift: [0.8, 26], ahead: 0.8, by: 'living-ground', zone: 2, film: 'cinematic-light' },
  'desert-low': { on: 'l-desert', name: 'Desert, low sun', look: { az: 19, el: 4.5, lens: 58, at: [-0.31167, 7.2883, 0.59842] }, sun: [23.5, 11], haze: { loss: 0.12 / 1300, fallsKm: 1.3 }, altKm: 0, by: 'living-ground', zone: 2.2, film: 'cinematic-light' },
  // One slope in the sun; the eye in the shade. The moment's places are counted from this land's middle, which lies at 2.144, -4.583 on the maker's own.
  'gap-in-cloud': { on: 'l-alpine', name: 'Gap in the cloud', look: { az: 135, el: 4, lens: 35, at: [0, 0, 2.29342] }, sun: [215, 24], haze: { loss: 0.07 / 1300, fallsKm: 1.3 }, altKm: 0, by: 'living-ground', zone: 0.3, film: 'cinematic-light',
    heaps: { cover: 0.62, baseKm: 1.5, deepKm: 0.65, loss: 0.05, wideKm: 1.5, seed: 5, flat: 0.2, rain: 0, moment: { sunny: [-0.442144, 0.484583, 0.11, 0.13], shaded: [-0.008144, 0.007583, 0.001, 0.07] } } },
  // The wood's own look was 7 degrees down, and the picture's 6 more up.
  'wood-shafts': { on: 'beech wood', name: 'Sunbeams in the wood', compass: true, look: { az: 0, el: -1, lens: 35 }, sun: [342, 33], haze: { loss: 3e-3, fallsKm: 0.06 }, altKm: 0.25, under: 0.03, by: 'photo-real', zone: -0.5, film: 'cinematic-photo' },
  shore: { on: 'l-stacks', name: 'Sea stacks', look: { az: 214, el: -3.5, lens: 35 }, sun: [209, 7], haze: { loss: 0.10 / 1300, fallsKm: 1.3 }, altKm: 0, wet: 0.6, waves: { wind: 3, dir: 35, longest: 12, still: 0, from: [-0.40958, -0.28679] }, by: 'living-ground', zone: 0.9, film: 'cinematic-light',
    heaps: { cover: 0.45, baseKm: 3.2, deepKm: 0.42, loss: 0.006, wideKm: 1.5, seed: 21, flat: 0.7, rain: 0, moment: { sunny: [-0.05959, -0.037713, 0, 0.05], shaded: [0.90041, 0.900287, 0, 0.3] } } },
} as const satisfies Readonly<Record<string, Picture>>;
export type PictureId = keyof typeof PICTURES;
export const PICTURE_IDS = Object.keys(PICTURES) as PictureId[];
export const pictureOf = (id: string): Picture => { const p = (PICTURES as Readonly<Record<string, Picture>>)[id]; if (!p) throw new Error(`No picture is called ${id}`); return p; };
const RAD = Math.PI / 180;
/** A way on the place's axes, up last. */
export const wayOf = (p: Picture, az: number, el: number): V3 => { const a = (p.compass ? 90 - az : az) * RAD, e = el * RAD; return [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)]; };
export const sunOfPicture = (p: Picture): V3 => wayOf(p, ...p.sun);
