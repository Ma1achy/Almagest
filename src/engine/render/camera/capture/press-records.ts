import type { SurveyPresetId } from '../../../../makers/cosmos/galaxy/types';

export interface PressReleaseRecord {
  readonly name: string;
  readonly survey: SurveyPresetId;
  readonly press: true;
  readonly reference: string;
  readonly seconds: number;
  readonly balance: readonly [number, number, number];
  readonly saturation: number;
  readonly shoulder: number;
  readonly vis?: number;
  readonly longCompression?: number;
}

export const PRESS_RELEASES: readonly PressReleaseRecord[] = [
  { name: 'Hubble press', survey: 'hst_acs_bvi', press: true, seconds: 600,
    reference: 'https://esahubble.org/images/heic0506a/',
    balance: [1.31, 1.35, 2.05], saturation: 1.85, shoulder: 3.65 },
  { name: 'JWST press (NIRCam)', survey: 'jwst_nircam', press: true, seconds: 450,
    reference: 'https://esawebb.org/images/potm2308b/',
    balance: [1.32, .74, 1.08], saturation: 2.25, shoulder: 4.35, longCompression: .22 },
  { name: 'JWST press (NIRCam+MIRI)', survey: 'jwst_feast_rgb', press: true, seconds: 450,
    reference: 'https://esawebb.org/images/potm2308a/',
    balance: [1.46, .81, .93], saturation: 1.65, shoulder: 5.15, longCompression: .36 },
  { name: 'Euclid ERO', survey: 'euclid_ero', press: true, seconds: 300,
    reference: 'https://arxiv.org/abs/2405.13496',
    balance: [.84, .69, 1.07], saturation: 1.55, shoulder: 3.45, vis: .65 },
  { name: 'Roman press', survey: 'roman_fornax_rgb', press: true, seconds: 180,
    reference: 'https://science.nasa.gov/asset/roman/fornax-a/',
    balance: [.65, .54, 1.02], saturation: 1.29, shoulder: 3.5 },
];
