// source: commits 9c9a7dc46, f69cebb74
export type Generator = 'accepted' | 'measured';
export const isAccepted = (p: { generator?: Generator }) => p.generator !== 'measured';

export type StarGroups = 'placed' | 'pattern';
type Grouped = { generator?: Generator; starGroups?: StarGroups; mergerActive?: boolean; tidalProgenitor?: boolean; localBubble?: number };
export const groupsPlaced = (p: Grouped) => !isAccepted(p) || (p.starGroups ? p.starGroups === 'placed' : !(p.mergerActive || p.tidalProgenitor));
export type RegionMaker = 'today' | 'showcase';
export const showcaseRegions = (p: Grouped & { regionMaker?: RegionMaker }) => isAccepted(p) && (p.regionMaker ? p.regionMaker === 'showcase' : !groupsPlaced(p) || (p.localBubble ?? 0) > 0);
// source: Milky Way showcase, cloud distances weighted by height as in cloudsAt in engine/render/volume/scene/origin.ts.
export const CLOUDS_BACK_KPC = [12, 20] as const, CLOUDS_HEIGHT = 3;
export const cloudsGoBack = (p: Grouped & { regionMaker?: RegionMaker }) => showcaseRegions(p) && groupsPlaced(p);
export const acceptedMark = (p: Grouped) => !groupsPlaced(p) ? 1 : (p.localBubble ?? 0) > 0 ? 16 : 8;

// source: The accepted Milky Way flight added about 300 stars to 500 catalogue points at a three-magnitude cut.
export const nearStars = (p: { generator?: Generator }): { older: boolean; short: number } => isAccepted(p) ? { older: false, short: 3 } : { older: true, short: 0 };

// source: ESTIMATE, .15 chosen by eye and face-on thread contrast
export const SCATTERED = .15;
// source: cloud/galaxy-real preview.py dims light by .7 of the extinction and leaves 85, 79 and 76 % of its tilted spiral in I, V and B;
// with this share of the scattered light the same galaxy keeps 86, 79 and 76 %
export const SCATTERED_SEEN = .34;
export const scatteredLight = (p: { generator?: Generator; scatteredLight?: number }) => p.scatteredLight ?? (isAccepted(p) ? SCATTERED : SCATTERED_SEEN);

export type BirthSites = 'ridge' | 'column';
export const birthSites = (p: { generator?: Generator; birthSites?: BirthSites }): BirthSites => p.birthSites ?? (isAccepted(p) ? 'ridge' : 'column');

export const cloudThreads = (p: { generator?: Generator; cloudThreads?: boolean }) => p.cloudThreads ?? isAccepted(p);
