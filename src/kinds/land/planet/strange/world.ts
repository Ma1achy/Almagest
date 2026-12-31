import { direction } from '../../../../core/math/geometry/cube';
import { clamp } from '../../../../core/math/vec';
import type { Frame, Vec3 } from '../../../../core/physics/frames/coordinates';
import type { FlatScene, FlatSpace } from '../../../../engine/render/debug-picture/scene';
import { grid } from '../../../../engine/render/debug-picture/surface/sphere';
import type { OpenWorld, WorldHost } from '../../../../engine/render/level/open-world';
import type { GroundBody } from '../../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../../engine/render/level/world';
import { readStrangeFromFaces } from '../../../../makers/cosmos/strange/face';
import type { StrangeChemistry, StrangeWorldReading } from '../../../../makers/cosmos/strange/record';
import { surfaceRadiusAlong } from '../../../../makers/cosmos/strange/radius';
import { sampleShapeSpot } from '../../../../makers/cosmos/strange/shape';
import type { PlaceAsked } from '../../../../universe/address/faces';
import { placeKey } from '../../../../universe/address/place-key';
import { Readings } from '../../../../universe/address/readings';
import { YEAR_STEPS } from '../../../../universe/time/clock';

const VIEW_FIGURE = 'strange-body/figure';
const VIEW_GRAVITY = 'strange-body/gravity';
const VIEW_CHEMISTRY = 'strange-body/chemistry';

// source: OURS, the figure and the rocks of a world take ages to change
const FIGURE_LASTS = YEAR_STEPS;

const CHEMISTRY_COLOUR: Readonly<Record<StrangeChemistry, number>> = {
  silicate: 0xff6b8eb8,
  carbon: 0xff4c5560,
  iron: 0xff788390,
  sulphur: 0xff3ec4e6,
  ammonia: 0xffd08866,
  salt: 0xffe4e8ec,
  gypsum: 0xff9ec2dc,
  methane: 0xff4488c8,
  'glass-rain': 0xffd46a2c,
  'rock-vapour': 0xff2c6ef0,
  steam: 0xffe8d4bc,
  'deep-ice': 0xffe2b470,
};

export interface StrangeBodyEntry {
  readonly address: string;
  readonly frame: Frame;
  readonly centreM: Vec3;
  readonly radiusM: number;
  readonly distanceM: number;
  readonly reading: StrangeWorldReading;
}

export interface StrangeBodySpace extends FlatSpace {
  strangeBodies?: StrangeBodyEntry[];
}

interface DrawnStrangeBody extends Cell {
  readonly body: GroundBody;
  readonly reading: StrangeWorldReading;
}

function packAbgr(r: number, g: number, b: number): number {
  const rb = Math.round(clamp(r, 0, 1) * 255);
  const gb = Math.round(clamp(g, 0, 1) * 255);
  const bb = Math.round(clamp(b, 0, 1) * 255);
  return (0xff000000 | (bb << 16) | (gb << 8) | rb) >>> 0;
}

function scaleColour(fraction: number): number {
  const t = clamp(fraction, 0, 1);
  if (t < 0.33) {
    const u = t / 0.33;
    return packAbgr(0.08 + 0.04 * u, 0.18 + 0.57 * u, 0.65 + 0.07 * u);
  }
  if (t < 0.66) {
    const u = (t - 0.33) / 0.33;
    return packAbgr(0.12 + 0.83 * u, 0.75 + 0.13 * u, 0.72 - 0.48 * u);
  }
  const u = (t - 0.66) / 0.34;
  return packAbgr(0.95 - 0.03 * u, 0.88 - 0.66 * u, 0.24 - 0.12 * u);
}

function drawBodyFigure(
  out: FlatScene,
  space: number,
  centreM: Vec3,
  reading: StrangeWorldReading,
  side: number,
  mode: string | undefined,
): void {
  const { record, figure, meanGravityMS2 } = reading;
  const maxDepartureM = Math.max(figure.meanRadiusM * 0.04, Math.abs(figure.axisXM - figure.axisZM));
  const baseInk = CHEMISTRY_COLOUR[record.surface.chemistry] ?? 0xff88aacc;
  for (let face = 0; face < 6; face++) {
    const points: Vec3[] = [];
    const colours: number[] = [];
    for (let y = 0; y <= side; y++) {
      for (let x = 0; x <= side; x++) {
        const dir = direction(face, (2 * x) / side - 1, (2 * y) / side - 1);
        const radius = surfaceRadiusAlong(figure, dir);
        const rM = radius.ok ? radius.value : figure.meanRadiusM;
        points.push([centreM[0] + rM * dir[0], centreM[1] + rM * dir[1], centreM[2] + rM * dir[2]]);
        if (mode === VIEW_FIGURE) {
          colours.push(scaleColour(0.5 + (rM - figure.meanRadiusM) / (2 * maxDepartureM)));
        } else if (mode === VIEW_GRAVITY) {
          const spot = sampleShapeSpot(record, dir, figure);
          const relG = spot.ok ? spot.value.effectiveGravityMS2 / Math.max(0.1, meanGravityMS2) : 1;
          colours.push(scaleColour((relG - 0.45) / 1.0));
        } else if (mode === VIEW_CHEMISTRY) {
          colours.push(baseInk);
        } else {
          const alb = record.surface.albedoHigh;
          colours.push(packAbgr(alb[0], alb[1], alb[2]));
        }
      }
    }
    grid(out, space, points, side, square => colours[square] ?? baseInk);
  }
}

export function strangeWorld(host: WorldHost): OpenWorld {
  const faults = new Set<string>();
  let changed = false;
  const readings = new Readings<StrangeWorldReading, PlaceAsked & { readonly body: GroundBody }>({ face: 'interior', lasts: FIGURE_LASTS, wake() { changed = true; host.wake(); },
    async read({ address, moment, body }, watch) {
      for (const taken of await Promise.all([host.take('interior'), host.take('climate')])) if (taken.ok) watch(taken.value);
      const system = body.chart?.record;
      return readStrangeFromFaces({ address, moment }, host.seed, host.take, {
        system, body: system?.bodies.find(b => b.id === body.sphere.id), imaginedLand: host.cause('imaginedLand'),
      });
    } });

  return {
    roots: ['strange-body'],
    begin(request) {
      changed = false;
      faults.clear();
      const view = request.debug.system;
      const active = view === VIEW_FIGURE || view === VIEW_GRAVITY || view === VIEW_CHEMISTRY;
      readings.begin(active);
    },
    news: () => changed,
    get late() {
      return readings.late;
    },
    get faults() {
      return [...faults];
    },
    about: key => readings.peek(key),
    levels({ request }): Record<string, WorldLevel<Cell>> {
      const view = request.debug.system;
      const isOverlay = view === VIEW_FIGURE || view === VIEW_GRAVITY || view === VIEW_CHEMISTRY;
      if (!isOverlay) return {};
      const bodies: WorldLevel<DrawnStrangeBody, GroundBody> = {
        *here(body, eye) {
          if (body.ring || body.sphere.albedo === undefined || !body.place) return;
          const address = placeKey(body.place);
          const answer = readings.at({ address, moment: eye.time, body });
          if (!answer) return;
          if (!answer.ok) {
            if (answer.error.kind !== 'nothing-there' && answer.error.kind !== 'part-not-in-yet') faults.add(JSON.stringify(answer.error));
            return;
          }
          yield { address, body, reading: answer.value };
        },
        size: ({ body, reading }) => ({
          distanceM: body.distanceM,
          radiusM: Math.max(body.sphere.radiusM, reading.figure.axisXM),
          errorM: 0,
        }),
        children: () => [],
        flat({ address, body, reading }, _eye, out, radiusPx) {
          if (radiusPx < 2) return;
          const frame = body.own ?? body.system;
          const centreM: Vec3 = body.own ? [0, 0, 0] : body.sphere.position;
          const spaceIndex = out.space(frame);
          const space = out.spaces[spaceIndex] as StrangeBodySpace;
          (space.strangeBodies ??= []).push({
            address,
            frame,
            centreM,
            radiusM: reading.figure.meanRadiusM,
            distanceM: body.distanceM,
            reading,
          });
          const side = Math.min(20, Math.max(3, Math.ceil(Math.sqrt(radiusPx) * 0.6)));
          drawBodyFigure(out, spaceIndex, centreM, reading, side, view);
        },
      };
      return { 'strange-body': bodies };
    },
  };
}
