// source: cloud/land-kinds terrain/exposure.ts, meters are set to about 12 % and the card reflects 18 %; under a low sun the card is tilted half-way to it
const CARD = 1.5, TILTED = .5;
export const cardHeld = (beam: number, sine: number, sky: number) => (beam * Math.max(sine, TILTED) + sky) / Math.PI / CARD;
