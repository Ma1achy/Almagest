import { cross, scale, unit } from '../../../core/math/vec';
import { parsecM } from '../../../core/physics/constants';
import { convert, type Frame, type Vec3 } from '../../../core/physics/frames/coordinates';
import { attemptAsync } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import { Shape, type FlatScene } from '../../../engine/render/debug-picture/scene';
import type { OpenWorld, WorldHost } from '../../../engine/render/level/open-world';
import { channelsOf, type Channels } from '../../../engine/render/picture/bands';
import { pictureMode } from '../../../engine/render/picture/mode';
import type { BodySpace } from '../../../engine/render/volume/scene/bodies';
import { beadsOf } from '../../../makers/cosmos/jets/beads';
import type { SystemStar } from '../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../engine/render/level/world';
import type { StarHome } from '../../../engine/render/star-life/level';
import type { JetSystemRecord } from '../../../makers/cosmos/jets/record';
import type { Answer, AnswerFault, PlaceAsked } from '../../../universe/address/faces';
import { touches } from '../../../universe/address/place-key';
import { createJetHistoryCache, resolveJet } from './resolve';

const VIEW_ID = 'jets/flow';
const COLOUR_FRESH = 0xffffeecc;
const COLOUR_AGED = 0xff4477ff;
const COLOUR_SHOCK = 0xff88aaff;
const COLOUR_TORUS = 0xff44bbff;
const COLOUR_CAVITY = 0xff778866;

interface PendingJet extends PlaceAsked {
  used: boolean;
  stop?: () => void;
  answer?: Answer<JetSystemRecord>;
}

interface DrawnJet extends Cell {
  readonly frame: Frame;
  readonly distanceM: number;
  readonly record: JetSystemRecord;
  readonly radiusM: number;
}

function drawCircle(out: FlatScene, space: number, axis: Vec3, radiusUnit: number, colour: number, segments: number) {
  const n = unit(axis);
  const u = unit(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const v = cross(n, u);
  let prev: Vec3 = scale(u, radiusUnit);
  for (let i = 1; i <= segments; i++) {
    const a = (2 * Math.PI * i) / segments;
    const ca = Math.cos(a) * radiusUnit;
    const sa = Math.sin(a) * radiusUnit;
    const cur: Vec3 = [ca * u[0] + sa * v[0], ca * u[1] + sa * v[1], ca * u[2] + sa * v[2]];
    out.line(space, prev, cur, colour);
    prev = cur;
  }
}

function drawJetOverlay(out: FlatScene, space: number, record: JetSystemRecord, unitToScene: number, radiusPx: number) {
  if (radiusPx < 4) {
    out.mark(space, 0, 0, 0, record.domain === 'young-star' ? COLOUR_SHOCK : COLOUR_FRESH, Math.max(radiusPx, 2), 2, Shape.diamond);
    return;
  }
  const stride = Math.max(1, Math.floor(120 / Math.max(radiusPx, 8)));
  for (const tube of record.tubes) {
    const nodes = tube.nodes;
    const colour = tube.radiation === 'shock-lines'
      ? COLOUR_SHOCK
      : tube.label.includes('hotspot') || tube.label.includes('jet')
        ? COLOUR_FRESH
        : COLOUR_AGED;
    for (let i = 0; i < nodes.length - 1; i += stride) {
      const a = nodes[i]!;
      const b = nodes[Math.min(i + stride, nodes.length - 1)]!;
      const pa: Vec3 = scale(a.position, unitToScene);
      const pb: Vec3 = scale(b.position, unitToScene);
      out.line(space, pa, pb, colour);
      if (radiusPx >= 18) {
        const ra = a.radius * unitToScene;
        const rb = b.radius * unitToScene;
        const binA = cross(a.tangent, a.normal);
        const binB = cross(b.tangent, b.normal);
        for (const side of [1, -1]) {
          out.line(
            space,
            [pa[0] + side * ra * a.normal[0], pa[1] + side * ra * a.normal[1], pa[2] + side * ra * a.normal[2]],
            [pb[0] + side * rb * b.normal[0], pb[1] + side * rb * b.normal[1], pb[2] + side * rb * b.normal[2]],
            colour,
          );
          out.line(
            space,
            [pa[0] + side * ra * binA[0], pa[1] + side * ra * binA[1], pa[2] + side * ra * binA[2]],
            [pb[0] + side * rb * binB[0], pb[1] + side * rb * binB[1], pb[2] + side * rb * binB[2]],
            colour,
          );
        }
      }
    }
    if (radiusPx >= 24) {
      for (const sh of tube.shocks.slice(0, 12)) {
        const node = nodes.find(n => n.arcLength >= sh.arcLength) ?? nodes[nodes.length - 1]!;
        const p: Vec3 = scale(node.position, unitToScene);
        const w = Math.max(node.radius, sh.innerRadiusShare * 0.4) * unitToScene;
        out.line(
          space,
          [p[0] - w * node.normal[0], p[1] - w * node.normal[1], p[2] - w * node.normal[2]],
          [p[0] + w * node.normal[0], p[1] + w * node.normal[1], p[2] + w * node.normal[2]],
          COLOUR_FRESH,
        );
      }
    }
  }
  if (record.dustRing && radiusPx >= 12) {
    const pcToScene = (parsecM / record.unitMetres) * unitToScene;
    const segments = Math.min(48, Math.max(12, Math.round(radiusPx * 0.5)));
    drawCircle(out, space, record.dustRing.axis, record.dustRing.sublimationRadiusPc * pcToScene, COLOUR_TORUS, segments);
    drawCircle(out, space, record.dustRing.axis, record.dustRing.outerRadiusPc * pcToScene, COLOUR_TORUS, segments);
  }
  if (record.cavity && radiusPx >= 20) {
    const lenS = record.cavity.lengthUnit * unitToScene;
    const widS = record.cavity.widthUnit * unitToScene;
    const ax = record.cavity.axis;
    const side = unit(cross(ax, Math.abs(ax[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
    for (const sgn of [1, -1]) {
      out.line(space, [0, 0, 0], [sgn * lenS * ax[0] + widS * side[0], sgn * lenS * ax[1] + widS * side[1], sgn * lenS * ax[2] + widS * side[2]], COLOUR_CAVITY);
      out.line(space, [0, 0, 0], [sgn * lenS * ax[0] - widS * side[0], sgn * lenS * ax[1] - widS * side[1], sgn * lenS * ax[2] - widS * side[2]], COLOUR_CAVITY);
    }
  }
}

export function jetWorld(host: WorldHost): OpenWorld {
  const pending = new Map<string, PendingJet>();
  const historyOf = createJetHistoryCache();
  let changed = false, lit = false;
  let channels: Channels | undefined;

  function forget(entry: PendingJet) {
    entry.stop?.();
    pending.delete(entry.address);
  }

  function wake(entry: PendingJet) {
    if (pending.get(entry.address) === entry) {
      changed = true;
      host.wake();
    }
  }

  const faultOf = (why: unknown): AnswerFault => ({ kind: 'not-loaded', face: 'holes', why: String(why) });

  async function load(entry: PendingJet): Promise<Answer<JetSystemRecord>> {
    const ages = await host.take('ages');
    if (ages.ok && pending.get(entry.address) === entry) {
      entry.stop = ages.value.moved?.(moved => {
        if (pending.get(entry.address) === entry && touches(moved, entry.address)) {
          forget(entry);
          changed = true;
          host.wake();
        }
      });
    }
    return resolveJet(host.take, host, { address: entry.address, moment: entry.moment }, historyOf);
  }

  const level: WorldLevel<DrawnJet, StarHome | SystemStar> = {
    *here(parent, eye) {
      let frame: Frame;
      let distanceM: number;
      if ('galaxy' in parent) {
        frame = parent.galaxy.frame;
        distanceM = parent.distanceM;
      } else if ('materialize' in parent) {
        const made = parent.materialize();
        if (!made) return;
        frame = made.scene.frame;
        const eyeOff = convert(eye.at, frame).offset;
        distanceM = Math.hypot(eyeOff[0], eyeOff[1], eyeOff[2]) * frame.unitPc * parsecM;
      } else {
        return;
      }
      const address = parent.address;
      let entry = pending.get(address);
      if (!entry) {
        entry = { address, moment: eye.time, used: true };
        pending.set(address, entry);
        heard(attemptAsync(() => load(entry!), faultOf).then(res => {
          entry!.answer = res.ok ? res.value : res;
          wake(entry!);
        }), 'Jets at ' + address);
      }
      entry.used = true;
      if (entry.answer?.ok) {
        const record = entry.answer.value;
        yield {
          address,
          frame,
          distanceM,
          record,
          radiusM: record.reachUnit * record.unitMetres,
        };
      }
    },
    size: ({ distanceM, radiusM }) => ({ distanceM, radiusM, errorM: 0 }),
    children: () => [],
    flat({ address, frame, record }, _eye, out, radiusPx) {
      if (radiusPx < 1) return;
      if (lit) {
        if (!channels) return;
        const space: BodySpace = out.spaces[out.space(frame)]!, source = address + '/jet';
        for (const [i, bead] of beadsOf(record, channels.windows).entries()) {
          (space.emitters ??= []).push({ galaxyAddress: source, address: source + '/' + i, positionM: bead.atM, radiusM: bead.radiusM, watts: bead.watts, transparent: true });
        }
        return;
      }
      const sceneUnitM = frame.unitPc * parsecM;
      const space = out.space(frame);
      drawJetOverlay(out, space, record, record.unitMetres / sceneUnitM, radiusPx);
    },
  };

  return {
    roots: [VIEW_ID],
    begin(request) {
      changed = false;
      lit = !!pictureMode(request.debug.system);
      const made = lit && request.pictureBands ? channelsOf(request.pictureBands) : undefined;
      channels = made && made.ok ? made.value : undefined;
      for (const entry of pending.values()) {
        if (!entry.used || request.time !== entry.moment || !lit && request.debug.system !== VIEW_ID) forget(entry);
        entry.used = false;
      }
    },
    get late() {
      return [...pending.values()].filter(e => e.used && !e.answer).map(e => e.address);
    },
    get faults() {
      return [...pending.values()].flatMap(e =>
        e.answer && !e.answer.ok && e.answer.error.kind !== 'nothing-there'
          ? [JSON.stringify(e.answer.error)]
          : [],
      );
    },
    about: key => pending.get(key)?.answer,
    news: () => changed,
    levels({ request }): Record<string, WorldLevel<Cell>> {
      return request.debug.system === VIEW_ID || pictureMode(request.debug.system) ? { [VIEW_ID]: level } : {};
    },
  };
}
