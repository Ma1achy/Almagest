/**
 * Which laws make a galaxy. 'accepted': the gas, dust and star layers of the pictures the owner accepted on 22 December (9c9a7dc46, carried on in f69cebb74), the default.
 * 'measured': the later laws, held to measurements one by one, whose pictures do not hold beside those yet. Each hands the march the same rows.
 */
export type Generator = 'accepted' | 'measured';
export const isAccepted = (p: { generator?: Generator }) => p.generator !== 'measured';

/**
 * Share of the starlight scattered by dust that is shown (parameter scatteredLight). The accepted pictures scattered light once, from
 * eight dimmed groups of stars. All of it, as computed since with repeated scattering (volume/starlight.ts), fills the dark threads to
 * half their depth, so the accepted look shows .15: chosen by eye and by the threads' contrast face-on (at 8 pixels .102 then, .108
 * with none of it, .056 with all). It is a look, not a measurement; 'measured' shows all.
 * Open: does the repeated scattering give back more light than the dust takes? Compare the light into and out of one ring. If it does,
 * that is a fault, and once mended the full strength may land near this by itself.
 */
export const SCATTERED = .15;
export const scatteredLight = (p: { generator?: Generator; scatteredLight?: number }) => p.scatteredLight ?? (isAccepted(p) ? SCATTERED : 1);
