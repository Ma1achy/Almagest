import { BALL_FLOATS, BallRows } from '../engine/body/ball-rows';
import type { BodyFrame } from '../engine/body/body-frame';
import type { BodyPass } from '../engine/body/pass';
import trace from '../engine/body/shaders/trace.wgsl?raw';
import cloudMarch from '../kinds/planet/shaders/cloud-march.wgsl?raw';
import air from '../engine/body/shaders/air.wgsl?raw';
import { projectView, segment, type LevelAnswer, type LevelMark } from '../engine/level';
import { COSTS } from '../kinds/planet/living/clouds';
import { LivingRows } from '../kinds/planet/living/living';
import { wet } from '../kinds/planet/living/record';
import { LAYERS, SIDE } from '../kinds/planet/living/stream';
import { NET } from '../kinds/planet/living/net';
import { ringMarks } from '../kinds/ring/levels';
import world from '../kinds/planet/living/shaders/world.wgsl?raw';
import type { LevelView } from '../engine/debug-views';

function shaderNumber(text: string, name: string) {
  const value = text.match(new RegExp('const ' + name + ' = ([0-9.]+)u?;'));
  if (!value) throw Error(`Read ${name} from the body trace`);
  return Number(value[1]);
}
const pointPx = shaderNumber(trace, 'POINT_PX'), landPx = shaderNumber(trace, 'LAND_PX');
const airSteps = shaderNumber(air, 'AIR_STEPS');
const lifeSteps = shaderNumber(world, 'LIFE_STEPS');
const lowKm = Number(world.match(/let low = steps == LIFE_STEPS && length\(eye\) - b.radius < ([0-9.]+);/)?.[1]);
if (!lowKm) throw Error('Read the height of the near air steps from the living trace');
const cloudSteps = Number(cloudMarch.match(/let limit = u32\(([0-9.]+) \* q\)/)?.[1]);
if (!cloudSteps) throw Error('Read the step limit from the cloud march');

export function sphereLevel(f: BodyFrame, row: number, giant = false): LevelMark | null {
  const sphere = f.order[row]!, at = f.eyeKm[row]!, depthM = 1000 * Math.hypot(...at);
  if (!depthM) return null;
  const axis = at.map(x => x * 1000 / depthM);
  const sine = Math.min(1, sphere.radiusM / depthM), angle = Math.asin(sine), cosine = Math.cos(angle);
  const off = Math.acos(Math.max(-1, Math.min(1, -axis[2]!)));
  if (off > angle + Math.atan(Math.hypot(f.width,f.height) / (2*f.focal))) return null;
  const centre = projectView(f, at);
  const inside = centre && centre.x >= 0 && centre.x < f.width && centre.y >= 0 && centre.y < f.height;
  const len = inside ? 1 / -axis[2]! : 1;
  const radiusPx = angle * f.focal * len ** 1.5;
  const inFront = (x: number, y: number, farM: number) => {
    const a = (x - f.width/2) / f.focal, b = (y - f.height/2) / f.focal;
    const along = (axis[0]! * a + axis[1]! * b - axis[2]!) / Math.hypot(a,b,1);
    if (along < cosine) return false;
    return depthM * (along - Math.sqrt(along**2 - cosine**2)) < farM;
  };
  let p = centre, lines;
  if (radiusPx > landPx || !inside) {
    const turn = Math.atan2(axis[1]!, axis[0]!), x = Math.cos(turn), y = Math.sin(turn);
    const rim = Array.from({ length: 129 }, (_, i) => {
      const a = i * Math.PI / 64, side = sine * Math.cos(a), up = sine * Math.sin(a);
      return [-y*side + x*axis[2]!*up, x*side + y*axis[2]!*up, -Math.sin(off)*up].map((v,k) => v + cosine * axis[k]!);
    });
    lines = rim.slice(1).flatMap((b,i) => segment(f,rim[i]!,b));
    if (!inside) p = lines[0]?.[0] ?? (inFront(f.width/2, f.height/2, Infinity) ? { x:f.width/2, y:f.height/2 } : null);
  }
  if (!p) return null;
  const point = radiusPx < pointPx, star = sphere.albedo === undefined;
  const ready = giant || f.balls[BALL_FLOATS * row + BallRows.float('albedo','land')]! > .5;
  const ground = ready && radiusPx > landPx;
  const level = star ? point ? 0 : 2 : point ? 0 : ground ? 2 : 1;
  const form = point ? 'point' : star ? 'disc' : ground ? giant ? 'giant' : 'ground' : 'ball';
  const waiting = sphere.land && !ready && radiusPx > landPx;
  return { ...p, radiusPx, depthM, frontM: depthM - sphere.radiusM, lines, inFront, label: sphere.id, solid: true, answer: { what: sphere.id, level, levels: 3,
    form, why: waiting ? 'not ready' : 'size', errorPx: point ? radiusPx : null, samples: 1, bytes: BALL_FLOATS * f.balls.BYTES_PER_ELEMENT } };
}

type Layers = Pick<BodyPass, 'life' | 'drawn' | 'airRow' | 'airNow'>;
export function bodyMarks(view: LevelView, f: BodyFrame, body: Layers) {
  const marks: LevelMark[] = [], covers: LevelMark[] = [];
  const { life } = body, head = life && new Uint32Array(life.store.data.buffer, life.store.data.byteOffset, life.store.data.length);
  f.order.forEach((s, row) => {
    const living = head?.[LivingRows.float('head','body')] === row;
    const m = sphereLevel(f, row, living && head[LivingRows.float('head','giant')] === 1);
    if (!m) return;
    covers.push(m);
    if (view === (s.albedo === undefined ? 'stars' : s.moon ? 'moons' : 'planets')) marks.push(m);
    const layer = (answer: LevelAnswer) => marks.push({ ...m, answer, solid: false });
    if (view === 'air' && body.airRow === row && body.airNow[1]! > 0) {
      const on = m.radiusPx > landPx, inside = m.depthM < s.radiusM + body.airNow[1]! * 1000;
      const low = living && m.depthM - s.radiusM < lowKm * 1000;
      layer({ what: s.id, level: on ? low ? 3 : inside ? 2 : 1 : 0, levels: 4, why: 'size', errorPx: null,
        form: !on ? 'mean' : low ? 'near steps' : inside ? 'growing steps' : 'even steps', samples: on ? living ? lifeSteps : airSteps : 0, bytes: body.airNow.byteLength });
    }
    if (!s.planet) return;
    if (!life || !living) {
      const cloud = view === 'clouds';
      if (cloud && s.planet.clouds !== 'off' || (view === 'sea' || view === 'water') && wet(s.planet)) {
        layer({ what: s.id, form: 'mean', level: 0, levels: cloud ? 2 + Object.keys(COSTS).length : view === 'sea' ? 2 : 3,
          why: m.radiusPx <= landPx ? 'size' : life ? 'budget' : 'not ready', errorPx: null, samples: 0, bytes: 0 });
      }
      return;
    }
    const clouds = head[LivingRows.float('head','clouds')]!, waves = head[LivingRows.float('head','waves')]!;
    const detailed = m.radiusPx > landPx;
    if (view === 'clouds' && s.planet.clouds !== 'off') {
      const pass = life.clouds.passes, grade = life.clouds.grade, settings = COSTS[grade].set;
      const ready = detailed && clouds === 1 && pass;
      const samples = ready ? Math.ceil(pass.width / settings.block) * Math.ceil(pass.height / settings.block) : 0;
      const weather = detailed && clouds === 2;
      const level = ready ? 2 + Object.keys(COSTS).indexOf(grade) : Number(weather);
      layer({ what: s.id, form: weather ? 'weather' : ready ? grade : 'mean', level, levels: 2 + Object.keys(COSTS).length,
        why: ready || weather ? 'budget' : life.waits && detailed ? 'not ready' : 'size', errorPx: null, samples, bytes: ready ? pass.bytes : null,
        steps: ready ? Math.floor(cloudSteps * settings.quality) : undefined });
    }
    if (view === 'sea' && wet(s.planet)) {
      const plan = detailed && waves === 1 ? life.waves.render?.p : null;
      layer({ what: s.id, form: plan ? 'waves' : 'mean', level: plan ? 1 : 0, levels: 2, why: life.waves.building ? 'not ready' : 'size',
        errorPx: null, samples: plan ? plan.n ** 2 * plan.bands.length : 0, bytes: life.waves.bytes });
    }
    if (view === 'water' && (waves || life.stream.building || wet(s.planet))) {
      const river = detailed && waves === 2, net = river && life.stream.net, sea = detailed && waves === 1;
      const bound = river ? life.stream.bound() : null;
      let bytes = life.waves.bytes;
      if (bound) {
        const { map, tab } = bound;
        // source: Stream.make, rgba16float mip chain and two 32-bit net grids
        bytes = tab.size + (net ? NET ** 2 * 2 * Uint32Array.BYTES_PER_ELEMENT : 0);
        for (let i = 0; i < map.mipLevelCount; i++) bytes += map.depthOrArrayLayers * (map.width >> i) * (map.height >> i) * 8;
      }
      const samples = river ? LAYERS * SIDE ** 2 + (net ? NET ** 2 : 0) : sea ? life.waves.render?.p.bands.length : 0;
      layer({ what: s.id, form: net ? 'river net' : river ? 'river' : sea ? 'waves' : 'mean', level: net ? 2 : river || sea ? 1 : 0,
        levels: 3, why: life.stream.building || life.waves.building ? 'not ready' : 'size', errorPx: null, samples, bytes: river && !bound ? null : bytes });
    }
  });
  if (view === 'rings') marks.push(...ringMarks(f, body.drawn));
  return { marks, covers };
}
