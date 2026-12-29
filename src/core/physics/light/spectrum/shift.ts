import { bandFromHz, type SpectralBand } from './bands';

// source: Special relativistic Doppler factor for emission at an angle in the observer frame.
export const dopplerFactor = (beta: number, cosine: number) =>
  Math.sqrt(1 - beta * beta) / (1 - beta * cosine);

// source: nu_emitted = (1 + z) nu_received.
export function restBandOf(band: SpectralBand, emittedPerReceived: number) {
  return bandFromHz(band.nuLoHz * emittedPerReceived, band.nuHiHz * emittedPerReceived, band.id, band.label);
}
