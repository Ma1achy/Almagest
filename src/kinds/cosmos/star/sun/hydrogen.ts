import { type Bands, onLine } from '../../../../core/physics/light/emission/bands';

// source: The red hydrogen line, um, and its width in ln(wavelength): the study's picture is the middle .05 nm of it.
export const H_ALPHA = .65628, LINE_WIDTH = 1.5e-4;
export const lineShare = (bands: Bands, c: number) => onLine(bands, c, H_ALPHA, 50 * LINE_WIDTH) ? Math.min(1, LINE_WIDTH / Math.max(bands.widths![c]!, 1e-9)) : 0;
