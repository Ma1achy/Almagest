// source: commits 9c9a7dc46, f69cebb74
export type Generator = 'accepted' | 'measured';
export const isAccepted = (p: { generator?: Generator }) => p.generator !== 'measured';

export type StarGroups = 'placed' | 'pattern';
type Grouped = { generator?: Generator; starGroups?: StarGroups; mergerActive?: boolean; tidalProgenitor?: boolean; localBubble?: number };
export const groupsPlaced = (p: Grouped) => !isAccepted(p) || (p.starGroups ? p.starGroups === 'placed' : !(p.mergerActive || p.tidalProgenitor));
export type RegionMaker = 'today' | 'showcase';
export const showcaseRegions = (p: Grouped & { regionMaker?: RegionMaker }) => isAccepted(p) && (p.regionMaker ? p.regionMaker === 'showcase' : !groupsPlaced(p) || (p.localBubble ?? 0) > 0);
/**
 * Between these distances of the eye from the centre (kpc; height over the plane counts CLOUDS_HEIGHT times, engine/volume/scene/origin.ts cloudsAt) the giant clouds of the showcase's regions cease to be bodies of their own and
 * become part of the gas map: seen whole, the Milky Way had them as a few round brown spots. Where stars are noise they stay, as in the accepted pictures. By distance
 * and not by a cloud's size on the picture, or the far clouds of the view from the Sun would go too. Only the Milky Way has such clouds with its groups
 * placed, unless someone asks for them (regionMaker), so its own scale is enough.
 */
export const CLOUDS_BACK_KPC = [12, 20] as const, CLOUDS_HEIGHT = 3;
export const cloudsGoBack = (p: Grouped & { regionMaker?: RegionMaker }) => showcaseRegions(p) && groupsPlaced(p);
export const acceptedMark = (p: Grouped) => !groupsPlaced(p) ? 1 : (p.localBubble ?? 0) > 0 ? 16 : 8;

/**
 * Which stars within 2 kpc of the eye are drawn one by one beside the catalogue (makers/galaxy/subsystems/near/groups.gpu.ts). The later laws draw the disc's older
 * stars (`older`) and those of the young groups, as deep as the picture could show. The accepted pictures have a calm sky, whose single stars are the
 * catalogue's: there the older ones stay light, and of the groups' own only those `short` magnitudes brighter than that are points. The others are left out near the eye:
 * laid back into the light of their group they were a blue haze over the sky at the Sun. A group glows from where its members melt together on the picture. 3: in the accepted flight through the Milky Way some 300 come beside the 500 points it had, the older picture having 800.
 */
export const nearStars = (p: { generator?: Generator }): { older: boolean; short: number } => isAccepted(p) ? { older: false, short: 3 } : { older: true, short: 0 };

// source: ESTIMATE, .15 chosen by eye and face-on thread contrast
export const SCATTERED = .15;
export const scatteredLight = (p: { generator?: Generator; scatteredLight?: number }) => p.scatteredLight ?? (isAccepted(p) ? SCATTERED : 1);

export const cloudThreads = (p: { generator?: Generator; cloudThreads?: boolean }) => p.cloudThreads ?? isAccepted(p);
