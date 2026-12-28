import { Shape, type FlatScene } from '../debug-picture/scene';
import {
  drawExtrudedBox,
  drawPolyline3,
  drawSiteMark,
  localPointToBody3,
  makeBodyTangentFrame,
  type BodyTangentFrame,
} from '../settlements/draw';
import {
  NET_KIND_RECORDS,
  partSpecOf,
  type CutImpactReport,
  type LinkFlowReading,
  type Metres,
  type NetKindId,
  type NetLink,
  type NetNode,
  type NodeFlowReading,
  type TapToSourceTrace,
} from '../../../makers/built/infrastructure';

export type InfrastructureDebugMode = 'flows' | 'trace' | 'cut' | 'years';

export interface InfrastructureDebugView {
  readonly mode: InfrastructureDebugMode;
  readonly kindFilter?: NetKindId;
  readonly trace?: TapToSourceTrace;
  readonly cut?: CutImpactReport;
}

export const INFRASTRUCTURE_DEBUG_COLOURS = {
  dimmed: 0xff3c424c,
  tracePath: 0xff58f6ff,
  traceSource: 0xff38ff90,
  tracePump: 0xffff9838,
  cutSevered: 0xff2828ff,
  cutFailedNode: 0xff3018d8,
  cutDegradedNode: 0xff30a8ff,
  cutSafeNode: 0xff68c858,
  sicknessAlert: 0xffe838e8,
  yearFounding: 0xff3478d8,
  yearMature: 0xff52b8c8,
  yearModern: 0xfff0d848,
  yearReused: 0xff48e8a8,
  yearRuined: 0xff66686e,
} as const;

function scaleAbgrBrightness(abgr: number, factor: number): number {
  const f = Math.max(0.18, Math.min(1.4, factor));
  const r = Math.min(255, Math.round((abgr & 0xff) * f));
  const g = Math.min(255, Math.round(((abgr >> 8) & 0xff) * f));
  const b = Math.min(255, Math.round(((abgr >> 16) & 0xff) * f));
  return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
}

export function colourForNetLink(
  link: NetLink,
  reading: LinkFlowReading | undefined,
  debug: InfrastructureDebugView,
): number {
  if (debug.mode === 'years') {
    if (link.state === 'ruined') return INFRASTRUCTURE_DEBUG_COLOURS.yearRuined;
    if (link.state === 'reused') return INFRASTRUCTURE_DEBUG_COLOURS.yearReused;
    if (link.builtYear <= 40) return INFRASTRUCTURE_DEBUG_COLOURS.yearFounding;
    if (link.builtYear <= 260) return INFRASTRUCTURE_DEBUG_COLOURS.yearMature;
    return INFRASTRUCTURE_DEBUG_COLOURS.yearModern;
  }

  if (debug.mode === 'trace' && debug.trace) {
    const onTrace = debug.trace.legs.some(l => l.linkId === link.id);
    return onTrace ? INFRASTRUCTURE_DEBUG_COLOURS.tracePath : INFRASTRUCTURE_DEBUG_COLOURS.dimmed;
  }

  if (debug.mode === 'cut' && debug.cut) {
    if (debug.cut.cutIds.includes(link.id)) return INFRASTRUCTURE_DEBUG_COLOURS.cutSevered;
    const afterFlow = debug.cut.afterByKind[link.netKind]?.linkFlows[link.id];
    if (!afterFlow || afterFlow.flowIn <= 1e-9) return INFRASTRUCTURE_DEBUG_COLOURS.dimmed;
    return INFRASTRUCTURE_DEBUG_COLOURS.cutSafeNode;
  }

  if (link.state === 'ruined') return INFRASTRUCTURE_DEBUG_COLOURS.yearRuined;
  if (link.state === 'failed' || reading?.state === 'failed') return INFRASTRUCTURE_DEBUG_COLOURS.cutSevered;

  const base = NET_KIND_RECORDS[link.netKind].debugColour;
  const flowFactor = reading && reading.flowIn > 0 ? 0.55 + 0.75 * reading.loadShare : 0.28;
  return scaleAbgrBrightness(base, flowFactor);
}

export function colourForNetNode(
  node: NetNode,
  reading: NodeFlowReading | undefined,
  debug: InfrastructureDebugView,
): number {
  if (debug.mode === 'years') {
    if (node.state === 'ruined') return INFRASTRUCTURE_DEBUG_COLOURS.yearRuined;
    if (node.state === 'reused') return INFRASTRUCTURE_DEBUG_COLOURS.yearReused;
    if (node.builtYear <= 40) return INFRASTRUCTURE_DEBUG_COLOURS.yearFounding;
    if (node.builtYear <= 260) return INFRASTRUCTURE_DEBUG_COLOURS.yearMature;
    return INFRASTRUCTURE_DEBUG_COLOURS.yearModern;
  }

  if (debug.mode === 'trace' && debug.trace) {
    if (debug.trace.sourceNodeIds.includes(node.id) || debug.trace.coupledPowerSourceIds.includes(node.id)) {
      return INFRASTRUCTURE_DEBUG_COLOURS.traceSource;
    }
    if (debug.trace.visitedNodeIds.includes(node.id)) {
      return (reading?.powerUsedForPumpW ?? 0) > 0
        ? INFRASTRUCTURE_DEBUG_COLOURS.tracePump
        : INFRASTRUCTURE_DEBUG_COLOURS.tracePath;
    }
    return INFRASTRUCTURE_DEBUG_COLOURS.dimmed;
  }

  if (debug.mode === 'cut' && debug.cut) {
    if (debug.cut.cutIds.includes(node.id)) return INFRASTRUCTURE_DEBUG_COLOURS.cutSevered;
    if (debug.cut.newlyFailedNodeIds.includes(node.id)) return INFRASTRUCTURE_DEBUG_COLOURS.cutFailedNode;
    if (debug.cut.degradedNodeIds.includes(node.id)) return INFRASTRUCTURE_DEBUG_COLOURS.cutDegradedNode;
    if (debug.cut.unaffectedSatisfiedNodeIds.includes(node.id)) return INFRASTRUCTURE_DEBUG_COLOURS.cutSafeNode;
    return INFRASTRUCTURE_DEBUG_COLOURS.dimmed;
  }

  if ((reading?.sicknessRate ?? 0) > 0.02) return INFRASTRUCTURE_DEBUG_COLOURS.sicknessAlert;
  if (node.state === 'ruined') return INFRASTRUCTURE_DEBUG_COLOURS.yearRuined;
  if (node.state === 'failed' || reading?.state === 'failed') return INFRASTRUCTURE_DEBUG_COLOURS.cutFailedNode;
  return NET_KIND_RECORDS[node.netKind].debugColour;
}

export function verticalOffsetForPartM(kind: NetKindId, subkind: string): Metres {
  const part = partSpecOf(kind, subkind);
  if (part.buriedDepthM > 0) return -part.buriedDepthM;
  if (part.overheadHeightM > 0) return part.overheadHeightM;
  return 0.35;
}

export function drawGroundNetLink(
  scene: FlatScene,
  tangent: BodyTangentFrame,
  link: NetLink,
  reading: LinkFlowReading | undefined,
  debug: InfrastructureDebugView,
): number {
  if (debug.kindFilter && link.netKind !== debug.kindFilter) return 0;
  const colour = colourForNetLink(link, reading, debug);
  const offsetM = verticalOffsetForPartM(link.netKind, link.subkind);
  return drawPolyline3(scene, tangent, link.points, link.elevationsM, colour, offsetM);
}

export function drawGroundNetWork(
  scene: FlatScene,
  tangent: BodyTangentFrame,
  node: NetNode,
  reading: NodeFlowReading | undefined,
  debug: InfrastructureDebugView,
  asSolidBox: boolean,
  coarseLowerM: Metres,
): { readonly patches: number; readonly marks: number } {
  if (debug.kindFilter && node.netKind !== debug.kindFilter) return { patches: 0, marks: 0 };
  const colour = colourForNetNode(node, reading, debug);
  const part = partSpecOf(node.netKind, node.subkind);
  if (asSolidBox && node.role !== 'user' && node.role !== 'junction') {
    const halfM = Math.max(2.5, Math.min(18, part.overheadHeightM * 0.45 + 3));
    const heightM = Math.max(2.2, part.overheadHeightM || 4);
    const ring = [
      [node.at[0] - halfM, node.at[1] - halfM],
      [node.at[0] + halfM, node.at[1] - halfM],
      [node.at[0] + halfM, node.at[1] + halfM],
      [node.at[0] - halfM, node.at[1] + halfM],
    ] as const;
    const patches = drawExtrudedBox(scene, tangent, ring, node.elevationM, heightM, colour, coarseLowerM);
    return { patches, marks: 0 };
  }
  const shape =
    node.state === 'ruined'
      ? Shape.cross
      : node.role === 'source'
        ? Shape.diamond
        : node.role === 'store'
          ? Shape.square
          : Shape.disc;
  drawSiteMark(scene, tangent, node.at, node.elevationM, colour, node.role === 'source' ? 5 : 3, 12, shape);
  return { patches: 0, marks: 1 };
}

export function drawSpaceNetLink(
  scene: FlatScene,
  frameIndex: number,
  link: NetLink,
  reading: LinkFlowReading | undefined,
  debug: InfrastructureDebugView,
): number {
  if (!link.spaceEndsM) return 0;
  if (debug.kindFilter && link.netKind !== debug.kindFilter) return 0;
  const colour = colourForNetLink(link, reading, debug);
  scene.line(frameIndex, [...link.spaceEndsM[0]], [...link.spaceEndsM[1]], colour);
  return 1;
}

export function drawSpaceNetNode(
  scene: FlatScene,
  frameIndex: number,
  node: NetNode,
  reading: NodeFlowReading | undefined,
  debug: InfrastructureDebugView,
): number {
  if (!node.spaceAtM) return 0;
  if (debug.kindFilter && node.netKind !== debug.kindFilter) return 0;
  const colour = colourForNetNode(node, reading, debug);
  const shape = node.state === 'ruined' ? Shape.cross : node.role === 'source' ? Shape.diamond : Shape.disc;
  scene.mark(frameIndex, node.spaceAtM[0], node.spaceAtM[1], node.spaceAtM[2], colour, 5, 2, shape, 800);
  return 1;
}

export { localPointToBody3, makeBodyTangentFrame };
