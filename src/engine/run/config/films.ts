interface CoupledCurve { gain: number; contrast: number; deep: number }
interface PrintCurve { gain: number; dye: number; keep: number }
export interface OldFilm { mix: readonly (readonly [number, number, number])[]; card: number;
  power: number; curve?: { gain: number; a: number; b: number; c: number; d: number; e: number; wide?: true } | CoupledCurve | PrintCurve;
  glare?: number; lamp?: number;
  meter?: { key: number; share: number; all?: true } }
const PLAIN = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const, ACES = { a: 2.51, b: .03, c: 2.43, d: .59, e: .14 } as const;
export const OLD_FILMS = {
  // source: tools/objects/planet-clouds/develop.py
  'planet-clouds': { mix: [[.90, .08, .02], [.04, .92, .04], [.02, .08, .90]], power: 1.38, card: 133289/Math.PI*1.30/28000 },
  // source: cloud/planet-surfaces (draw.ts)
  'planet-surfaces': { mix: PLAIN, power: 0, curve: { ...ACES, gain: .72 }, card: 1/Math.PI, meter: { key: .6, share: .95 } },
  // source: cloud/landforms-dry (camera.ts, draw.ts)
  'landforms': { mix: PLAIN, power: 0, curve: { ...ACES, gain: .72 }, card: 1/Math.PI, meter: { key: .74, share: .95, all: true } },
  // source: cloud/landforms-water (draw.ts)
  'landforms-water': { mix: PLAIN, power: 0, curve: { ...ACES, gain: .52 }, card: 1 },
  // source: cloud/planet-lava (develop.ts)
  'planet-lava': { mix: [[.93, .035, .035], [.035, .93, .035], [.014, .035, .951]], power: 0, curve: { ...ACES, gain: .82, wide: true }, card: 1 },
  // source: cloud/planet-geology (optics.rs, view.rs)
  'planet-geology': { mix: PLAIN, power: 0, curve: { gain: 1.05, a: 1.506, b: .06, c: 1.458, d: .59, e: .1 }, card: 1 },
  // source: cloud/disc-volume-4 disc-volume/develop.py `curve` with film 1 and shots.py TONE, TONES: each layer goes through n^contrast / (n^contrast + k), middle grey to itself, after the couplers have raised the shares of warm light to the power `deep`; `high` puts the brightest hundredth of the light `at` times over white, so that blazing parts burn out as in a photograph of a fire; `a` of the light is spread by the lens
  'disc-volume': { mix: PLAIN, power: 0, curve: { gain: 1, contrast: 1.2, deep: 1.6 }, card: 1, glare: .065, meter: { key: 8, share: .99 } },
  'disc-volume-thick': { mix: PLAIN, power: 0, curve: { gain: 1, contrast: 1.9, deep: 2.6 }, card: 1, glare: .1, meter: { key: 2.3, share: .99 } },
  // source: cloud/jets-2 jets-2/develop.py `film` and `glare`, and cloud/live-jets live-jets/picture.py, its curve 1 - e^(-x (1 + .15 x) / (1 + .12 x)) here within a tenth of x; the layers overlap as a camera's do and an eye's do not, so that the red of hydrogen reaches green and blue too, by the .35 to .5 of the red that beside-reference.png of cloud/live-jets-images holds; 1.2 is where the brightest of 200 pixels stands; `lamp`, OURS, how many whites of the sky a star may spread through the lens, so that the one in the middle does not drown its knots
  'young-jet': { mix: [[.90, .08, .02], [.32, .62, .06], [.22, .08, .70]], power: 1.05, card: 1, glare: .08, lamp: 8, meter: { key: 1.2, share: .995 } },
  // source: cloud/compact-look-4 compact-look/scenes3.py `film3`, a long-shouldered print that keeps a part of its colour in the highlights; stars-look/develop.py `glare`
  'nebula-print': { mix: PLAIN, power: 0, curve: { gain: 1, dye: 1.5, keep: .62 }, card: 1, glare: .08, lamp: 8 },
} as const satisfies Record<string, OldFilm>;
export type OldFilmId = keyof typeof OLD_FILMS;
