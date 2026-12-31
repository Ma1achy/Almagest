import { clamp } from '../../../math/vec';
import { mean3, type Bands } from '../emission/bands';
import { linearToSrgbScalar as shown, srgbToLinearScalar as read } from '../srgb.twin';

declare const held: unique symbol;
type Three<What extends string> = readonly [number, number, number] & { readonly [held]: What };
export type LinearRgb = Three<'light of a screen, in its own red, green and blue'>;
export type ScreenRgb = Three<'numbers sent to a screen'>;
export type InBands = Three<'light or share of light in the bands of a picture'>;

const named = <T extends Three<string>>(numbers: readonly [number, number, number]) => numbers as T;
export const linearRgb = (red: number, green: number, blue: number) => named<LinearRgb>([red, green, blue]);
export const screenRgb = (red: number, green: number, blue: number) => named<ScreenRgb>([red, green, blue]);
export const toScreen = ([red, green, blue]: LinearRgb) => screenRgb(shown(red), shown(green), shown(blue));
export const fromScreen = ([red, green, blue]: ScreenRgb) => linearRgb(read(red), read(green), read(blue));

// source: OURS, the edges between the three colours that give the 428 colours of paints.json back through the bands of an eye, 0.011 from them in the mean
export const RGB_EDGES_UM = [[0.475, 0.495], [0.575, 0.595]] as const;
const past = (um: number, [from, to]: readonly [number, number]) => clamp((um - from) / (to - from), 0, 1);

export function rgbSharesAt(um: number): readonly [red: number, green: number, blue: number] {
  const [blueToGreen, greenToRed] = RGB_EDGES_UM, green = past(um, blueToGreen), red = past(um, greenToRed);
  return [red, green - red, 1 - green];
}
export function reflectanceAt(rgb: LinearRgb, um: number): number {
  const [red, green, blue] = rgbSharesAt(um);
  return red * rgb[0] + green * rgb[1] + blue * rgb[2];
}
export const rgbInBands = (bands: Bands, rgb: LinearRgb) => named<InBands>(mean3(bands, um => reflectanceAt(rgb, um)));

type Row = readonly number[];
// source: OURS, light that is told as a screen shows it, exact where the bands are cones; a paint cannot use this, as it may ask for less than no light at some wavelength
export function shownLightInBands([red, green, blue]: LinearRgb, fromScreen: readonly Row[]): InBands {
  const into = ([ofRed = 0, ofGreen = 0, ofBlue = 0]: Row = []) => ofRed * red + ofGreen * green + ofBlue * blue;
  return named<InBands>([into(fromScreen[0]), into(fromScreen[1]), into(fromScreen[2])]);
}
