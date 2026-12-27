// The galaxies and moments of the galaxy-look pictures, for live.mjs: npx vite-node tools/objects/galaxy-census/look-list.ts > list.json
// Run in each version: the census parameters are that version's, the camera (live.mjs) is the same.
import { drawnParams } from '../../../src/makers/galaxy/census-drawn';
import { PRESETS } from '../../../src/makers/galaxy/procedural';
import { showcase } from '../../../src/universe/census/population';

// source: chosen by mass and type among the census discs, each near the middle of its kind's lopsidedness or above it
const CENSUS = [[4, 'clumpy-dwarf'], [49, 'small-spiral'], [22, 'barred'], [67, 'spiral'], [0, 'heavy-barred'], [36, 'lenticular']] as const;
const VIEWS = [['face', 0], ['tilted', 60]] as const;
// source: group-sim.ts: the two heaviest cores first come closest at 1970 and 1050 Myr
const GROUPS = [[3, 77, 1970], [4, 1234, 1050]] as const;

const census = CENSUS.flatMap(([index, what]) => {
  const g = showcase(index);
  return VIEWS.map(([view, inclination]) => ({ name: `census-${what}-${view}`, view: inclination, address: { showcase: index, hi: g.name.hi, lo: g.name.lo }, clockGyr: g.t, params: drawnParams(g) }));
});
const groups = GROUPS.flatMap(([members, seed, pass]) => [['before', pass - 400], ['at', pass], ['after', pass + 500]].map(([when, groupTimeMyr]) => ({
  name: `group-${members}-${seed}-${when}`, view: 30, address: { preset: 'spiral', seed, groupMembers: members }, clockMyr: groupTimeMyr,
  params: { ...PRESETS.spiral, seed, groupMembers: members, groupTimeMyr: groupTimeMyr as number },
})));
console.log(JSON.stringify([...census, ...groups]));
