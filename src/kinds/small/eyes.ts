/** What carries the picture, by size (instrument.ts of cloud/inner-zoom): each eye has its true sharpness, and `drawn` is the one view that no instrument gives, and says so on the picture. */
export type Eye = 'camera' | 'macro' | 'light' | 'fluorescence' | 'dark field' | 'polarised' | 'sem' | 'tem' | 'cryo' | 'probe' | 'drawn';
/** Rayleigh: the smallest distance told apart, m. */
export const lightLimit = (lambda: number, na: number): number => 0.61 * lambda / na;
export const EYES: Readonly<Record<Eye, { label: string; /** m; 0: none. */ sharp: number }>> = {
  camera: { label: 'Light, camera', sharp: 1e-5 }, macro: { label: 'Light, macro lens', sharp: 2e-6 }, light: { label: 'Light microscope', sharp: lightLimit(550e-9, 1.4) },
  fluorescence: { label: 'Light, fluorescence', sharp: lightLimit(550e-9, 1.4) }, 'dark field': { label: 'Light microscope, dark field', sharp: lightLimit(550e-9, 0.65) },
  polarised: { label: 'Light, crossed polarisers', sharp: 2.5e-7 }, sem: { label: 'Electrons, scanning', sharp: 1.5e-9 }, tem: { label: 'Electrons, through a thin slice', sharp: 1.5e-9 }, cryo: { label: 'Electrons, through ice', sharp: 0.8e-9 }, probe: { label: 'Probe, in false colour', sharp: 0.2e-9 }, drawn: { label: 'Drawn: no instrument sees this', sharp: 0 },
};
