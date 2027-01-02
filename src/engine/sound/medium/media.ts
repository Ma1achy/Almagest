import { failed, succeeded, type Result } from '../../../core/result';
import type { SoundMedium } from '../../../makers/shared/sound/wave/medium';
import { ATM } from './dense-co2';
import { gasMedium, waterMedium } from './index';

// source: of the rock world 483 K at 100 atmospheres on its plain and 330 in its basin (src/makers/life/alien/rock-world); of thin air 610 Pa and 220 K, as over Mars.
const MEDIA = {
  'earth-air': () => gasMedium({ pressurePa: ATM, temperatureK: 293.15, molarKg: 0.02896 }),
  helium: () => gasMedium({ pressurePa: ATM, temperatureK: 293.15, molarKg: 0.0040026, gases: { he: 1 } }),
  'thin-air': () => gasMedium({ pressurePa: 610, temperatureK: 220, molarKg: 0.04401, gases: { co2: 1 } }),
  'thick-co2': () => gasMedium({ pressurePa: 100 * ATM, temperatureK: 483, molarKg: 0.04401, gases: { co2: 1 } }),
  'deep-co2': () => gasMedium({ pressurePa: 330 * ATM, temperatureK: 483, molarKg: 0.04401, gases: { co2: 1 } }),
  water: () => waterMedium({ temperatureK: 293.15, depthM: 0 }),
  vacuum: () => null,
} as const satisfies Record<string, () => SoundMedium | null>;
export const MEDIUM_NAMES: readonly string[] = Object.keys(MEDIA);
export interface NoSuchMedium { readonly kind: 'no-such-medium'; readonly name: string }
const isMedium = (name: string): name is keyof typeof MEDIA => Object.hasOwn(MEDIA, name);
export const mediumNamed = (name: string): Result<SoundMedium | null, NoSuchMedium> => isMedium(name) ? succeeded(MEDIA[name]()) : failed({ kind: 'no-such-medium', name });
