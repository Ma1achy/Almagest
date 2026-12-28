import type { Frame } from '../../../core/physics/frames/coordinates';
import * as det from '../../../core/math/det';
import { places } from '../../../universe/systems/orbits/orbit';
import { AU, type Vector3 } from '../../../universe/systems/record';
import type { SystemAtMoment } from '../../../universe/births/types';
import { SCREEN, Shape, type FlatPoint, type FlatScene } from '../debug-picture/scene';

const TAU = 2 * Math.PI;
const INK_CLOUD = 0xff8a7a68;
const INK_INFALL = 0xff5ca8ff;
const INK_JET = 0xffff66d8;
const INK_DISC = 0xff4ad295;
const INK_GAP = 0xffff5454;
const INK_WATER_LINE = 0xff48c8ff;
const INK_ROCK_LINE = 0xffff9848;
const INK_CO_LINE = 0xffb48eff;
const INK_BOILED = 0xffffe054;
const INK_WORLD = 0xffffc478;
const INK_EJECTED = 0xffff4878;
const INK_PAIR = 0xff66ffcc;
const INK_TROJAN = 0xffd2ff64;
const INK_RING = 0xffe4d8ff;
const INK_TIMELINE_BG = 0xff647288;
const INK_TIMELINE_CURSOR = 0xffffeb55;

function drawCircleXY(
  out: FlatScene,
  space: number,
  centerM: FlatPoint,
  radiusM: number,
  colour: number,
  segments = 48,
): void {
  if (!(radiusM > 0)) return;
  let prev: FlatPoint = [centerM[0] + radiusM, centerM[1], centerM[2]];
  for (let i = 1; i <= segments; i++) {
    const a = (TAU * i) / segments;
    const next: FlatPoint = [
      centerM[0] + radiusM * det.cos(a),
      centerM[1] + radiusM * det.sin(a),
      centerM[2],
    ];
    out.line(space, prev, next, colour);
    prev = next;
  }
}

function drawArcXY(
  out: FlatScene,
  space: number,
  centerM: FlatPoint,
  radiusM: number,
  startRad: number,
  spanRad: number,
  colour: number,
  stepsCount = 6,
): void {
  let prev: FlatPoint = [
    centerM[0] + radiusM * det.cos(startRad),
    centerM[1] + radiusM * det.sin(startRad),
    centerM[2],
  ];
  for (let i = 1; i <= stepsCount; i++) {
    const a = startRad + (spanRad * i) / stepsCount;
    const next: FlatPoint = [
      centerM[0] + radiusM * det.cos(a),
      centerM[1] + radiusM * det.sin(a),
      centerM[2],
    ];
    out.line(space, prev, next, colour);
    prev = next;
  }
}

export interface BirthDrawSummary {
  readonly linesAdded: number;
  readonly marksAdded: number;
}

export function drawSystemBirth(
  out: FlatScene,
  systemFrame: Frame,
  snapshot: SystemAtMoment,
): BirthDrawSummary {
  const space = out.space(systemFrame);
  const linesBefore = out.lines.count;
  const marksBefore = out.marks.count;

  if (snapshot.stage === 'cloud') {
    const rM = snapshot.cloud.coreRadiusAu * AU;
    drawCircleXY(out, space, [0, 0, 0], rM, INK_CLOUD, 48);
    let prevXZ: FlatPoint = [rM, 0, 0];
    for (let i = 1; i <= 36; i++) {
      const a = (TAU * i) / 36;
      const nextXZ: FlatPoint = [rM * det.cos(a), 0, rM * det.sin(a)];
      out.line(space, prevXZ, nextXZ, INK_CLOUD);
      prevXZ = nextXZ;
    }
    out.mark(space, 0, 0, 0, INK_CLOUD, 8, 3, Shape.diamond, 2 * rM);
    return { linesAdded: (out.lines.count - linesBefore) / 2, marksAdded: out.marks.count - marksBefore };
  }

  const where = places(snapshot.system, snapshot.moment);

  for (const disc of snapshot.discs) {
    const center = (where.get(disc.hostId) ?? [0, 0, 0]) as Vector3;
    if (disc.alive) {
      drawCircleXY(out, space, center, disc.innerEdgeAu * AU, INK_ROCK_LINE, 32);
      drawCircleXY(out, space, center, disc.gasOuterAu * AU, INK_DISC, 64);
      drawCircleXY(out, space, center, disc.iceLinesAu.water * AU, INK_WATER_LINE, 48);
      if (disc.iceLinesAu.co < disc.gasOuterAu) {
        drawCircleXY(out, space, center, disc.iceLinesAu.co * AU, INK_CO_LINE, 48);
      }
      for (const gap of disc.gaps) {
        drawCircleXY(out, space, center, Math.max(0.02, gap.radiusAu - 0.5 * gap.widthAu) * AU, INK_GAP, 48);
        drawCircleXY(out, space, center, (gap.radiusAu + 0.5 * gap.widthAu) * AU, INK_GAP, 48);
      }
    }

    if (disc.infall.active) {
      const envM = disc.infall.envelopeRadiusAu * AU;
      const halfAngle = disc.infall.cavityHalfAngleRad;
      for (const signZ of [1, -1] as const) {
        for (let k = 0; k < 4; k++) {
          const az = (TAU * k) / 4;
          const tip: FlatPoint = [
            center[0] + envM * Math.sin(halfAngle) * det.cos(az),
            center[1] + envM * Math.sin(halfAngle) * det.sin(az),
            center[2] + signZ * envM * Math.cos(halfAngle),
          ];
          out.line(space, center, tip, INK_INFALL);
        }
      }
      for (const st of disc.infall.streamers) {
        let prev: FlatPoint | null = null;
        for (let s = 0; s <= 12; s++) {
          const r = st.landAu * (1 + 0.32 * s) * AU;
          const a = st.phaseRad + 0.14 * s;
          const pt: FlatPoint = [
            center[0] + r * det.cos(a),
            center[1] + r * det.sin(a),
            center[2] + r * Math.sin(st.tiltRad) * (s / 12),
          ];
          if (prev) out.line(space, prev, pt, INK_INFALL);
          prev = pt;
        }
      }
    }

    if (disc.jet.active) {
      for (const knot of disc.jet.knots) {
        out.mark(
          space,
          center[0] + knot.lateralOffsetAu[0] * AU,
          center[1] + knot.lateralOffsetAu[1] * AU,
          center[2] + knot.distanceAu * AU,
          INK_JET,
          5,
          2,
          Shape.disc,
          2 * knot.radiusAu * AU,
        );
      }
    }

    if (disc.boiled) {
      const frontM = disc.boiled.frontRadiusAu * AU;
      const tailM = disc.boiled.tailLengthAu * AU;
      const away = disc.boiled.awayFromHotStar;
      drawCircleXY(out, space, center, frontM, INK_BOILED, 36);
      out.line(
        space,
        center,
        [center[0] + away[0] * tailM, center[1] + away[1] * tailM, center[2] + away[2] * tailM],
        INK_BOILED,
      );
    }
  }

  for (const bundle of snapshot.levels) {
    const center = (where.get(bundle.hostId) ?? [0, 0, 0]) as Vector3;
    const ink = bundle.kind === 'disc' ? INK_DISC : INK_CLOUD;
    if (bundle.chosenLevel === 'glow') {
      out.mark(space, center[0], center[1], center[2], ink, 7, 3, Shape.disc, 2 * bundle.glow.outerRadiusAu * AU);
    } else if (bundle.chosenLevel === 'bands') {
      for (const b of bundle.bands) {
        drawCircleXY(out, space, center, 0.5 * (b.innerAu + b.outerAu) * AU, ink, 36);
      }
    } else {
      for (const p of bundle.pieces) {
        drawArcXY(out, space, center, p.radiusAu * AU, p.azimuthRad - 0.4 * p.arcRad, 0.8 * p.arcRad, ink, 3);
      }
    }
  }

  for (const em of snapshot.embryos) {
    const pos = (where.get(em.bodyId) ?? [em.currentAu * AU, 0, 0]) as Vector3;
    const hostPos = (where.get(em.hostId) ?? [0, 0, 0]) as Vector3;
    out.mark(space, pos[0], pos[1], pos[2], INK_WORLD, 6, 3, Shape.disc, 2 * em.radiusM);
    if (em.circumplanetaryDiscAu > 0) {
      drawCircleXY(out, space, pos, em.circumplanetaryDiscAu * AU, INK_DISC, 24);
    }
    if (snapshot.stage !== 'finished' && Math.abs(em.formedAu - em.currentAu) > 0.05) {
      const dx = pos[0] - hostPos[0], dy = pos[1] - hostPos[1], dz = pos[2] - hostPos[2];
      const len = Math.max(Math.hypot(dx, dy, dz), 1);
      const scale = (em.formedAu * AU) / len;
      out.line(space, [hostPos[0] + dx * scale, hostPos[1] + dy * scale, hostPos[2] + dz * scale], pos, INK_WORLD);
    }
  }

  for (const ej of snapshot.thrownOut) {
    const hostPos = (where.get(ej.bornAbout) ?? [0, 0, 0]) as Vector3;
    const angle = ej.orbitBeforeEjection.node + ej.orbitBeforeEjection.peri;
    const distM = ej.currentDistanceAu * AU;
    const pt: FlatPoint = [
      hostPos[0] + distM * det.cos(angle),
      hostPos[1] + distM * det.sin(angle),
      hostPos[2] + distM * Math.sin(ej.orbitBeforeEjection.inc),
    ];
    out.mark(space, pt[0], pt[1], pt[2], INK_EJECTED, 6, 3, Shape.cross, 2 * ej.radiusM);
    if (ej.stateAtMoment === 'ejected') {
      out.line(space, hostPos, pt, INK_EJECTED);
    }
  }

  for (const pair of snapshot.company.worldPairs) {
    out.mark(space, pair.barycentrePositionM[0], pair.barycentrePositionM[1], pair.barycentrePositionM[2], INK_PAIR, 6, 3, Shape.diamond);
    out.line(space, pair.primaryPositionM, pair.secondaryPositionM, INK_PAIR);
    out.mark(space, pair.primaryPositionM[0], pair.primaryPositionM[1], pair.primaryPositionM[2], INK_PAIR, 5, 2, Shape.disc);
    out.mark(space, pair.secondaryPositionM[0], pair.secondaryPositionM[1], pair.secondaryPositionM[2], INK_PAIR, 5, 2, Shape.disc);
  }

  for (const tr of snapshot.company.trojans) {
    out.mark(space, tr.positionM[0], tr.positionM[1], tr.positionM[2], INK_TROJAN, 6, 3, Shape.diamond, 2 * tr.radiusM);
  }

  for (const ring of snapshot.rings) {
    const hostPos = (where.get(ring.hostBodyId) ?? [0, 0, 0]) as Vector3;
    drawCircleXY(out, space, hostPos, ring.innerM, INK_RING, 36);
    drawCircleXY(out, space, hostPos, ring.outerM, INK_RING, 36);
    for (const feat of ring.features) {
      if (feat.kind === 'gap') drawCircleXY(out, space, hostPos, feat.radiusM, INK_GAP, 36);
    }
  }

  if (snapshot.company.drifter) {
    out.mark(space, 0, 0, 0, INK_PAIR, 8, 4, Shape.disc, 2 * snapshot.company.drifter.radiusM);
    for (const m of snapshot.company.drifter.moons) {
      const mPos = (where.get(m.id) ?? [m.orbit?.a ?? 0, 0, 0]) as Vector3;
      out.mark(space, mPos[0], mPos[1], mPos[2], INK_WORLD, 5, 2, Shape.disc, 2 * m.radius);
    }
  }

  return {
    linesAdded: (out.lines.count - linesBefore) / 2,
    marksAdded: out.marks.count - marksBefore,
  };
}

function logTimelineFraction(ageMyr: number): number {
  if (ageMyr <= 0) {
    const clamped = Math.max(-1.5, ageMyr);
    return 0.12 * ((clamped + 1.5) / 1.5);
  }
  const minLog = Math.log10(0.02);
  const maxLog = Math.log10(12000);
  const x = (Math.log10(Math.max(ageMyr, 0.02)) - minLog) / (maxLog - minLog);
  return 0.12 + 0.88 * Math.min(1, Math.max(0, x));
}

export interface TimelineReading {
  readonly x0Px: number;
  readonly x1Px: number;
  readonly yPx: number;
  readonly cursorXPx: number;
  readonly ticksDrawn: number;
  readonly eventsMarked: number;
}

export function drawBirthTimeline(
  out: FlatScene,
  snapshot: SystemAtMoment,
  viewport: { readonly widthPx: number; readonly heightPx: number; readonly writeLabels?: boolean },
): TimelineReading {
  const margin = Math.max(24, Math.round(viewport.widthPx * 0.06));
  const x0Px = margin;
  const x1Px = Math.max(x0Px + 100, viewport.widthPx - margin);
  const yPx = Math.max(24, viewport.heightPx - 36);
  const span = x1Px - x0Px;

  out.line(SCREEN, [x0Px, yPx, 0], [x1Px, yPx, 0], INK_TIMELINE_BG);

  const ticksMyr = [-1, 0, 0.1, 1, 10, 100, 1000, 4600] as const;
  for (const t of ticksMyr) {
    const x = x0Px + span * logTimelineFraction(t);
    out.line(SCREEN, [x, yPx - 5, 0], [x, yPx + 5, 0], INK_TIMELINE_BG);
    if (viewport.writeLabels) {
      const label = t < 0 ? `${t}M` : t >= 1000 ? `${t / 1000}G` : `${t}M`;
      out.text(SCREEN, [0, 0, 0], label, INK_TIMELINE_BG, x - 8, yPx + 8, 1);
    }
  }

  for (const ev of snapshot.events) {
    const x = x0Px + span * logTimelineFraction(ev.ageMyr);
    const ink = ev.kind.startsWith('impact') || ev.kind === 'world-ejected'
      ? INK_EJECTED
      : ev.kind.startsWith('disc')
        ? INK_DISC
        : INK_INFALL;
    out.mark(SCREEN, x, yPx, 0, ink, 6, 4, Shape.diamond);
  }

  const cursorXPx = x0Px + span * logTimelineFraction(snapshot.ageMyr);
  out.mark(SCREEN, cursorXPx, yPx - 6, 0, INK_TIMELINE_CURSOR, 8, 5, Shape.pin);
  if (viewport.writeLabels) {
    out.text(SCREEN, [0, 0, 0], `${snapshot.stage} ${snapshot.ageMyr.toFixed(2)} Myr`, INK_TIMELINE_CURSOR, x0Px, yPx - 20, 1);
  }

  return {
    x0Px,
    x1Px,
    yPx,
    cursorXPx,
    ticksDrawn: ticksMyr.length,
    eventsMarked: snapshot.events.length,
  };
}
