// Operations a pixel for the dark matter view, counted from the shader and the bodies each pixel really meets.
// npx vite-node tools/objects/dark-matter/cost.ts
import { apply3, bodyReach, CLUMP_COLUMN, REACH_COLUMN, type DarkBody, type Vec3 } from '../../../src/makers/galaxy/physics/dark-matter';
import { findScenario } from '../../../src/makers/galaxy/presets';
import { buildDarkScene, type DarkScene } from '../../../src/makers/galaxy/scene/dark-matter-scene';
import { WEB_FLOATS } from '../../../src/makers/galaxy/scene/dark-surroundings';

// fs_column by hand: ray 26, map 15, closest approach 25, edge and scale 11; a term costs 12 for a whole chord, 32 from inside (atan as 12).
const BODY = 77, CHORD = 12, PART = 32, TONE = 40, WEB = 75;
const W = 3024, H = 1890, params = findScenario('milky_way').params;

function cost(name: string, s: DarkScene, eye: Vec3, bodies: DarkBody[] = s.bodies, web = false) {
  const index = new Map(s.bodies.map((b, i) => [b, i])), clump = new Set(s.groups.flatMap(g => g.band.flatMap((b, i) => b >= 0 ? [s.bodies[g.first+i]!] : [])));
  // The renderer's own rules: broad bodies go to a target an eighth the size, small clumps take three terms.
  const F = H/2/Math.tan(22.5*Math.PI/180), down = web ? Math.min(8, Math.max(1, Math.floor(F*250/Math.hypot(...eye)/3))) : 8;
  const list = bodies.map(b => {
    const d = Math.max(1e-6, Math.hypot(...eye.map((x, i) => x-b.centre[i]!))), size = [0, 3, 6].map(k => 1/Math.hypot(b.map[k]!, b.map[k+1]!, b.map[k+2]!));
    const core = Math.min(...b.terms.map(t => t.s))*Math.min(...size), few = s.few.get(index.get(b)!), skirt = s.few.get(index.get(b)!-1);
    const small = size[0]!*F < 3.5*d;
    return { share: core*F > 7*down*d ? 1/(down*down) : 1, n: small && skirt ? -1 : small && few ? few.terms.length : b.terms.length,
    b, o: apply3(b.map, eye.map((x, i) => x-b.centre[i]!)), r2: bodyReach(b, clump.has(b) ? CLUMP_COLUMN : REACH_COLUMN)**2 }; }).filter(q => q.n >= 0);
  const back = eye.map(x => x/Math.hypot(...eye)) as Vec3, l = Math.hypot(back[0], back[1]) || 1, right: Vec3 = [-back[1]/l, back[0]/l, 0];
  const lower: Vec3 = [back[1]*right[2]-back[2]*right[1], back[2]*right[0]-back[0]*right[2], back[0]*right[1]-back[1]*right[0]];
  const f = H/2/Math.tan(22.5*Math.PI/180);
  let layers = 0, ops = 0, most = 0, webLayers = 0;
  const samples = 240, webBodies = web ? s.web! : undefined;
  for (let i = 0; i < samples; i++) {
    const x = (((i*.7548776662)%1)-.5)*W/f, y = (((i*.5698402910)%1)-.5)*H/f, d = [0, 1, 2].map(k => x*right[k]!+y*lower[k]!-back[k]!) as Vec3;
    let own = TONE;
    for (const { b, o, r2, share, n } of list) {
      const q = apply3(b.map, d), dd = q[0]**2+q[1]**2+q[2]**2, z = o[0]*q[0]+o[1]*q[1]+o[2]*q[2], oo = o[0]**2+o[1]**2+o[2]**2;
      if (oo-z*z/dd > r2 || (z > 0 && oo > r2)) continue;
      layers++;
      own += share*(BODY+n*(oo > r2 ? CHORD : PART));
    }
    if (webBodies) for (let c = 0; c < webBodies.count; c += 8) {
      const k = c*WEB_FLOATS, a = webBodies.cells, rel = [0, 1, 2].map(j => eye[j]!-a[k+j]!) as Vec3;
      if (Math.abs(rel[0]*back[0]+rel[1]*back[1]+rel[2]*back[2]-Math.hypot(...eye)) > 10000) continue;
      const m = [a[k+4]!, 0, 0, a[k+8]!, a[k+9]!, 0, a[k+12]!, a[k+13]!, a[k+14]!], o = apply3(m, rel), q = apply3(m, d);
      const dd = q[0]**2+q[1]**2+q[2]**2, z = o[0]*q[0]+o[1]*q[1]+o[2]*q[2];
      if (z < 0 && o[0]**2+o[1]**2+o[2]**2-z*z/dd < 2.6**2) webLayers += 8;
    }
    ops += own;
    most = Math.max(most, own);
  }
  const down2 = down*down;
  const mean = ops/samples+webLayers/samples*WEB/down2;
  console.log(`| ${name} | ${bodies.length} | ${(layers/samples).toFixed(1)}${web ? ` + ${(webLayers/samples).toFixed(0)} web, 1/${down2} pixels` : ''} | ${mean.toFixed(0)} | ${most.toFixed(0)} | ${(mean*W*H/1e9).toFixed(1)} |`);
}
console.log('| view | bodies | bodies met by a pixel | operations a pixel | worst pixel | 1e9 a frame at 3024x1890 |\n|---|---|---|---|---|---|');
const smooth = buildDarkScene(params, { clumps: false }), g = smooth.groups, pair = (k: number) => smooth.bodies.slice(g[k]!.outer, g[k]!.outer+3);
cost('one halo, 500 kpc', smooth, [330, 330, 190], pair(0));
cost('one halo, from the Sun', smooth, [8.2, 0, .02], pair(0));
cost('three haloes, 3 Mpc', smooth, [2200, 1500, 1100], [...pair(0), ...pair(1), ...pair(2)]);
const web = buildDarkScene(params, { web: true, clumps: false }), hundred = web.bodies.slice(-200);
cost('a hundred haloes, 30 Mpc', web, [20000, 18000, 12000], hundred);
const full = buildDarkScene(params);
cost('whole scene with clumps, 500 kpc', full, [330, 330, 190]);
cost('whole scene with clumps, from the Sun', full, [8.2, 0, .02]);
cost('cluster of 58 galaxies', buildDarkScene(params, { place: 'cluster' }), [3300, 2500, 1500]);
cost('web, 62 Mpc', web, [45000, 35000, 25000], web.bodies, true);
