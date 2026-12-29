/** Numbers of first_galaxy_bubble.png (scenes.py _bubble), for the page. */
import { look } from './web-view';
export const CELLS = 200;
export const BUBBLE = { z: 11, centre: [229.22928322208764, 34.82602050898616, 24.7921149067872], across: 10, level: 12, photons: 3.285027119652977e53, years: 1.2e8, clump: 3, threads: [.25, 16], seed: 5 } as const;
const eye: [number, number, number] = [.455, .385, .535];
export const BUBBLE_VIEW = { eye, rows: look(eye, [.5, .5, .495]), tan: .95, steps: 220, far: 1.2, soft: .022, ionised: [.008, .008, .012], neutral: [.08, .20, .52], rim: [.75, .315, .465], dims: [2.4, 1.95, 1.5], /** That gives .5 to the brightest three in a hundred of the old march. */ exposure: 4.682 } as const;
export const BUBBLE_WORDS = 'A first galaxy in the bubble it has cleared, redshift 11, 420 million years after the start. Labelled view: blue fog is neutral hydrogen, the pink skin is gas being ionised now.';
