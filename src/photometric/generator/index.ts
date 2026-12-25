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
 * It is not that too much comes back: followed photon by photon through the noise of one ring, dust takes the light that the rule of
 * dv_step_light gives back within 2 %, at face-on depths of .3 to 2.4 (a slab with stars 300 pc and dust 110 pc high). That checks
 * the rule; the table's own light (volume/starlight.ts) was not read back from a chip.
 */
export const SCATTERED = .15;
export const scatteredLight = (p: { generator?: Generator; scatteredLight?: number }) => p.scatteredLight ?? (isAccepted(p) ? SCATTERED : 1);

/**
 * How far the single clouds near the Sun are drawn as dark branching threads (parameter cloudThreads). The accepted pictures read a cloud's
 * structure once, where the ray passes nearest: a cut through dense sheets, which shows as threads. Since then three places stand for the
 * whole way through, which is nearer to the column a cloud has, and soft. The accepted look mixes the two: threads on a dark body. A look.
 */
export const cloudThreads = (p: { generator?: Generator; cloudThreads?: number }) => p.cloudThreads ?? (isAccepted(p) ? .6 : 0);
