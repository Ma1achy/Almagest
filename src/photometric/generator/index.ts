/**
 * Which laws make a galaxy. 'accepted': the gas, dust and star layers of the pictures the owner accepted on 22 December (9c9a7dc46, carried on in f69cebb74), the default.
 * 'measured': the later laws, held to measurements one by one, whose pictures do not hold beside those yet. Each hands the march the same rows.
 */
export type Generator = 'accepted' | 'measured';
export const isAccepted = (p: { generator?: Generator }) => p.generator !== 'measured';

/**
 * How the stars under 100 Myr lie in a galaxy of the accepted look (parameter starGroups). 'placed': group by group, each at its place
 * (physics/young-stars.ts), with the light that the gas forms now and a bar that fades into the disc. 'pattern': as the accepted pictures had it, a
 * sharper noise over the whole disc with a few hundredths of that light, and the 64 largest clouds as bodies of their own. Left out it is 'placed', but 'pattern' in a merger's two galaxies
 * and in the Milky Way, whose accepted pictures were made so. A galaxy keeps one of them wherever the eye stands.
 */
export type StarGroups = 'placed' | 'pattern';
type Grouped = { generator?: Generator; starGroups?: StarGroups; mergerActive?: boolean; tidalProgenitor?: boolean; localBubble?: number };
export const groupsPlaced = (p: Grouped) => !isAccepted(p) || (p.starGroups ? p.starGroups === 'placed' : !(p.mergerActive || p.tidalProgenitor || (p.localBubble ?? 0) > 0));
/**
 * Who makes the births and the glowing regions of a galaxy of the accepted look (parameter regionMaker). 'today': the maker every other galaxy has, many
 * regions, each with the stars that light it and those round it. 'showcase': as the accepted pictures of 23 December had them, a fifth to a third as many and each
 * two to four times as bright in hydrogen; a galaxy seen whole shows them as red dots. Left out it is 'today' where the groups are placed, but 'showcase' in the Milky Way.
 */
export type RegionMaker = 'today' | 'showcase';
export const showcaseRegions = (p: Grouped & { regionMaker?: RegionMaker }) => isAccepted(p) && (p.regionMaker ? p.regionMaker === 'showcase' : !groupsPlaced(p) || (p.localBubble ?? 0) > 0);
/** Mark of an accepted galaxy in its pattern (stellar-volume.ts, DustClip disc.y), its arms' strength on top: 1 stars as noise, 8 groups placed, 16 groups placed and still the slender bar, the Milky Way's. */
export const acceptedMark = (p: Grouped) => !groupsPlaced(p) ? 1 : (p.localBubble ?? 0) > 0 ? 16 : 8;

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
 * Whether the single clouds are read as the accepted pictures read them (parameter cloudThreads): once, where the ray passes nearest, a cut
 * through dense sheets that shows as dark branching threads. Since then three places stand for the whole way through, which is nearer to
 * the column a cloud has, and soft.
 */
export const cloudThreads = (p: { generator?: Generator; cloudThreads?: boolean }) => p.cloudThreads ?? isAccepted(p);
