import { dcos, dsin, vUnit, type Vec3 } from './det';
import { MATERIALS, ballLimits, fixedJointLimits, hingePitch, makeLegPair } from './parts';
import type { BodyRecord, ChainRecord, JointRecord } from './record';

export const QUADRUPED_BASE: BodyRecord = (() => {
  const hind = makeLegPair(0, -0.52, 0.18, -0.02, 0.36, 0.34, 0.16, 0.055, true);
  const fore = makeLegPair(1, 0.52, 0.17, -0.02, 0.35, 0.35, 0.16, 0.05, true);
  return {
    id: 'quadruped-strider',
    material: MATERIALS.vertebrate!,
    trunkHalfLengthM: 0.56,
    trunkHalfWidthM: 0.2,
    bellyClearanceM: 0.52,
    spineFlexRad: 0.26,
    spineSideBendRad: 0.14,
    joints: [
      { id: 'root', parent: null, restOffsetM: [0, 0, 0.88], restDir: [1, 0, 0], lengthM: 1.1, radiusM: 0.18, massKg: 48, limitsRad: ballLimits(0.45, 0.55, 0.55) },
      ...hind.joints,
      ...fore.joints,
      { id: 'neck.0', parent: 'root', restOffsetM: [0.55, 0, 0.1], restDir: [0.65, 0, 0.76], lengthM: 0.24, radiusM: 0.08, limitsRad: ballLimits(0.4, 0.9, 0.8) },
      { id: 'neck.1', parent: 'neck.0', restOffsetM: [0.15, 0, 0.18], restDir: [0.7, 0, 0.71], lengthM: 0.22, radiusM: 0.065, limitsRad: ballLimits(0.4, 0.9, 0.8) },
      { id: 'head', parent: 'neck.1', restOffsetM: [0.15, 0, 0.16], restDir: [0.92, 0, -0.38], lengthM: 0.24, radiusM: 0.07, limitsRad: ballLimits(0.45, 0.95, 1.1) },
      { id: 'ear.l', parent: 'head', restOffsetM: [-0.02, 0.07, 0.08], restDir: [-0.2, 0.5, 0.84], lengthM: 0.14, radiusM: 0.02, limitsRad: ballLimits(0.6, 0.8, 0.8) },
      { id: 'ear.r', parent: 'head', restOffsetM: [-0.02, -0.07, 0.08], restDir: [-0.2, -0.5, 0.84], lengthM: 0.14, radiusM: 0.02, limitsRad: ballLimits(0.6, 0.8, 0.8) },
      { id: 'tail.0', parent: 'root', restOffsetM: [-0.56, 0, 0.04], restDir: [-0.75, 0, -0.66], lengthM: 0.18, radiusM: 0.03, limitsRad: ballLimits(0.7, 0.9, 0.9) },
      { id: 'tail.1', parent: 'tail.0', restOffsetM: [-0.13, 0, -0.12], restDir: [-0.55, 0, -0.83], lengthM: 0.18, radiusM: 0.022, limitsRad: ballLimits(0.8, 1.0, 1.0) },
      { id: 'tail.2', parent: 'tail.1', restOffsetM: [-0.1, 0, -0.15], restDir: [-0.35, 0, -0.94], lengthM: 0.16, radiusM: 0.015, limitsRad: ballLimits(0.9, 1.1, 1.1) },
    ],
    chains: [
      ...hind.chains,
      ...fore.chains,
      { id: 'gaze', role: 'look', joints: ['neck.0', 'neck.1', 'head'], targetKey: 'look', meanSaccadeS: 3.2, rangeRad: 0.85 },
      { id: 'ear.left', role: 'swing', kind: 'ear', joints: ['ear.l'], naturalHz: 4.2, dampingRatio: 0.35, dragPerS: 2.2 },
      { id: 'ear.right', role: 'swing', kind: 'ear', joints: ['ear.r'], naturalHz: 4.2, dampingRatio: 0.35, dragPerS: 2.2 },
      { id: 'tail', role: 'swing', kind: 'tail', joints: ['tail.0', 'tail.1', 'tail.2'], naturalHz: 1.8, dampingRatio: 0.32, dragPerS: 1.6, windAreaM2: 0.02 },
    ],
    ranges: { legScale: [0.7, 1.4], trunkScale: [0.75, 1.35], massScale: [0.5, 2.2], neckScale: [0.6, 1.5] },
  };
})();

export const HEXAPOD_BASE: BodyRecord = (() => {
  const p0 = makeLegPair(0, -0.34, 0.16, -0.02, 0.22, 0.24, 0, 0.024);
  const p1 = makeLegPair(1, 0.0, 0.18, -0.02, 0.21, 0.23, 0, 0.024);
  const p2 = makeLegPair(2, 0.34, 0.16, -0.02, 0.2, 0.22, 0, 0.024);
  return {
    id: 'hexapod-walker',
    material: MATERIALS.arthropod!,
    trunkHalfLengthM: 0.42,
    trunkHalfWidthM: 0.15,
    bellyClearanceM: 0.12,
    spineFlexRad: 0.1,
    spineSideBendRad: 0.12,
    joints: [
      { id: 'root', parent: null, restOffsetM: [0, 0, 0.26], restDir: [1, 0, 0], lengthM: 0.84, radiusM: 0.12, massKg: 6.5, limitsRad: ballLimits(0.4, 0.45, 0.45) },
      ...p0.joints,
      ...p1.joints,
      ...p2.joints,
      { id: 'head', parent: 'root', restOffsetM: [0.44, 0, 0.02], restDir: [1, 0, -0.1], lengthM: 0.14, radiusM: 0.07, limitsRad: ballLimits(0.35, 0.65, 0.85) },
      { id: 'feeler.l.0', parent: 'head', restOffsetM: [0.1, 0.05, 0.04], restDir: [0.85, 0.35, 0.39], lengthM: 0.18, radiusM: 0.008, limitsRad: ballLimits(0.7, 0.9, 0.9) },
      { id: 'feeler.l.1', parent: 'feeler.l.0', restOffsetM: [0.15, 0.06, 0.07], restDir: [0.9, 0.3, 0.1], lengthM: 0.16, radiusM: 0.005, limitsRad: ballLimits(0.9, 1.0, 1.0) },
      { id: 'feeler.r.0', parent: 'head', restOffsetM: [0.1, -0.05, 0.04], restDir: [0.85, -0.35, 0.39], lengthM: 0.18, radiusM: 0.008, limitsRad: ballLimits(0.7, 0.9, 0.9) },
      { id: 'feeler.r.1', parent: 'feeler.r.0', restOffsetM: [0.15, -0.06, 0.07], restDir: [0.9, -0.3, 0.1], lengthM: 0.16, radiusM: 0.005, limitsRad: ballLimits(0.9, 1.0, 1.0) },
    ],
    chains: [
      ...p0.chains,
      ...p1.chains,
      ...p2.chains,
      { id: 'gaze', role: 'look', joints: ['head'], targetKey: 'look', meanSaccadeS: 2.0, rangeRad: 0.7 },
      { id: 'feeler.l', role: 'swing', kind: 'ear', joints: ['feeler.l.0', 'feeler.l.1'], naturalHz: 3.4, dampingRatio: 0.3, dragPerS: 2.0 },
      { id: 'feeler.r', role: 'swing', kind: 'ear', joints: ['feeler.r.0', 'feeler.r.1'], naturalHz: 3.4, dampingRatio: 0.3, dragPerS: 2.0 },
    ],
    ranges: { legScale: [0.65, 1.5], trunkScale: [0.7, 1.4], massScale: [0.4, 2.5] },
  };
})();

export const BIPED_BASE: BodyRecord = (() => {
  const legs = makeLegPair(0, 0, 0.13, -0.02, 0.45, 0.45, 0, 0.06);
  return {
    id: 'biped-walker',
    material: MATERIALS.vertebrate!,
    trunkHalfLengthM: 0.16,
    trunkHalfWidthM: 0.18,
    bellyClearanceM: 0.78,
    spineFlexRad: 0.18,
    spineSideBendRad: 0.12,
    joints: [
      { id: 'root', parent: null, restOffsetM: [0, 0, 0.92], restDir: [0, 0, 1], lengthM: 0.54, radiusM: 0.15, massKg: 38, limitsRad: ballLimits(0.35, 0.45, 0.45) },
      ...legs.joints,
      { id: 'neck', parent: 'root', restOffsetM: [0, 0, 0.52], restDir: [0, 0, 1], lengthM: 0.12, radiusM: 0.055, limitsRad: ballLimits(0.4, 0.65, 0.85) },
      { id: 'head', parent: 'neck', restOffsetM: [0, 0, 0.12], restDir: [1, 0, 0], lengthM: 0.2, radiusM: 0.095, limitsRad: ballLimits(0.4, 0.75, 1.05) },
      { id: 'arm.l.0', parent: 'root', restOffsetM: [0, 0.21, 0.46], restDir: [0.05, 0.08, -1], lengthM: 0.3, radiusM: 0.045, limitsRad: ballLimits(1.4, 1.6, 1.4) },
      { id: 'arm.l.1', parent: 'arm.l.0', restOffsetM: [0.02, 0.02, -0.3], restDir: [0.2, 0, -0.98], lengthM: 0.27, radiusM: 0.038, limitsRad: hingePitch(-2.3, 0.05) },
      { id: 'hand.l', parent: 'arm.l.1', restOffsetM: [0.05, 0, -0.26], restDir: [0.3, 0, -0.95], lengthM: 0.12, radiusM: 0.03, limitsRad: ballLimits(0.8, 0.9, 0.6) },
      { id: 'arm.r.0', parent: 'root', restOffsetM: [0, -0.21, 0.46], restDir: [0.05, -0.08, -1], lengthM: 0.3, radiusM: 0.045, limitsRad: ballLimits(1.4, 1.6, 1.4) },
      { id: 'arm.r.1', parent: 'arm.r.0', restOffsetM: [0.02, -0.02, -0.3], restDir: [0.2, 0, -0.98], lengthM: 0.27, radiusM: 0.038, limitsRad: hingePitch(-2.3, 0.05) },
      { id: 'hand.r', parent: 'arm.r.1', restOffsetM: [0.05, 0, -0.26], restDir: [0.3, 0, -0.95], lengthM: 0.12, radiusM: 0.03, limitsRad: ballLimits(0.8, 0.9, 0.6) },
    ],
    chains: [
      ...legs.chains,
      { id: 'gaze', role: 'look', joints: ['neck', 'head'], targetKey: 'look', meanSaccadeS: 2.8, rangeRad: 1.0 },
      { id: 'arm.left', role: 'arm', joints: ['arm.l.0', 'arm.l.1', 'hand.l'], poleDir: [-1, 0.3, 0], targetKey: 'graspLeft', gripperJoint: 'hand.l' },
      { id: 'arm.right', role: 'arm', joints: ['arm.r.0', 'arm.r.1', 'hand.r'], poleDir: [-1, -0.3, 0], targetKey: 'graspRight', gripperJoint: 'hand.r' },
    ],
    ranges: { legScale: [0.8, 1.25], armScale: [0.8, 1.3], massScale: [0.6, 1.8] },
  };
})();

export const SWIMMER_BASE: BodyRecord = {
  id: 'pelagic-swimmer',
  material: MATERIALS.vertebrate!,
  trunkHalfLengthM: 0.6,
  trunkHalfWidthM: 0.12,
  bellyClearanceM: 0.2,
  joints: [
    { id: 'root', parent: null, restOffsetM: [0, 0, 1.0], restDir: [1, 0, 0], lengthM: 0.32, radiusM: 0.11, massKg: 4.2, limitsRad: ballLimits(0.4, 0.5, 0.6) },
    { id: 'head', parent: 'root', restOffsetM: [0.28, 0, 0], restDir: [1, 0, 0], lengthM: 0.22, radiusM: 0.09, limitsRad: ballLimits(0.25, 0.4, 0.5) },
    { id: 'spine.1', parent: 'root', restOffsetM: [-0.28, 0, 0], restDir: [-1, 0, 0], lengthM: 0.26, radiusM: 0.095, limitsRad: ballLimits(0.3, 0.4, 0.7) },
    { id: 'spine.2', parent: 'spine.1', restOffsetM: [-0.26, 0, 0], restDir: [-1, 0, 0], lengthM: 0.24, radiusM: 0.07, limitsRad: ballLimits(0.3, 0.4, 0.8) },
    { id: 'caudal', parent: 'spine.2', restOffsetM: [-0.24, 0, 0], restDir: [-1, 0, 0], lengthM: 0.24, radiusM: 0.04, limitsRad: ballLimits(0.35, 0.45, 0.95) },
    { id: 'fin.l', parent: 'root', restOffsetM: [0.06, 0.11, -0.04], restDir: [-0.3, 0.92, -0.25], lengthM: 0.22, radiusM: 0.02, limitsRad: ballLimits(0.9, 0.7, 0.7) },
    { id: 'fin.r', parent: 'root', restOffsetM: [0.06, -0.11, -0.04], restDir: [-0.3, -0.92, -0.25], lengthM: 0.22, radiusM: 0.02, limitsRad: ballLimits(0.9, 0.7, 0.7) },
  ],
  chains: [
    { id: 'body-wave', role: 'swim', joints: ['root', 'spine.1', 'spine.2', 'caudal'], side: 0, amplitudeShare: 0.12, eelShare: 0.3 },
    { id: 'fin.left', role: 'fin', joints: ['fin.l'], side: 1, amplitudeShare: 0.28, eelShare: 0 },
    { id: 'fin.right', role: 'fin', joints: ['fin.r'], side: -1, amplitudeShare: 0.28, eelShare: 0 },
    { id: 'gaze', role: 'look', joints: ['head'], targetKey: 'look', meanSaccadeS: 2.5, rangeRad: 0.45 },
  ],
  ranges: { lengthScale: [0.4, 3.0], eelShare: [0.0, 1.0] },
};

export const WINGED_FLYER_BASE: BodyRecord = {
  id: 'membrane-flyer',
  material: MATERIALS.vertebrate!,
  trunkHalfLengthM: 0.28,
  trunkHalfWidthM: 0.1,
  bellyClearanceM: 0.15,
  joints: [
    { id: 'root', parent: null, restOffsetM: [0, 0, 1.8], restDir: [1, 0, 0], lengthM: 0.45, radiusM: 0.08, massKg: 1.8, limitsRad: ballLimits(0.7, 0.6, 0.7) },
    { id: 'head', parent: 'root', restOffsetM: [0.26, 0, 0.03], restDir: [1, 0, 0], lengthM: 0.16, radiusM: 0.055, limitsRad: ballLimits(0.4, 0.7, 0.9) },
    { id: 'wing.l.0', parent: 'root', restOffsetM: [0.06, 0.08, 0.03], restDir: [0.05, 0.99, 0.08], lengthM: 0.48, radiusM: 0.025, limitsRad: ballLimits(1.3, 0.8, 0.8) },
    { id: 'wing.l.1', parent: 'wing.l.0', restOffsetM: [0.02, 0.48, 0.03], restDir: [-0.1, 0.99, 0.0], lengthM: 0.52, radiusM: 0.016, limitsRad: ballLimits(1.2, 0.9, 0.9) },
    { id: 'wing.r.0', parent: 'root', restOffsetM: [0.06, -0.08, 0.03], restDir: [0.05, -0.99, 0.08], lengthM: 0.48, radiusM: 0.025, limitsRad: ballLimits(1.3, 0.8, 0.8) },
    { id: 'wing.r.1', parent: 'wing.r.0', restOffsetM: [0.02, -0.48, 0.03], restDir: [-0.1, -0.99, 0.0], lengthM: 0.52, radiusM: 0.016, limitsRad: ballLimits(1.2, 0.9, 0.9) },
    { id: 'tail.0', parent: 'root', restOffsetM: [-0.24, 0, 0], restDir: [-1, 0, -0.08], lengthM: 0.28, radiusM: 0.02, limitsRad: ballLimits(0.5, 0.6, 0.6) },
  ],
  chains: [
    { id: 'wing.left', role: 'wing', joints: ['wing.l.0', 'wing.l.1'], side: 1, spanM: 2.1, areaM2: 0.52, glideShare: 0.35 },
    { id: 'wing.right', role: 'wing', joints: ['wing.r.0', 'wing.r.1'], side: -1, spanM: 2.1, areaM2: 0.52, glideShare: 0.35 },
    { id: 'gaze', role: 'look', joints: ['head'], targetKey: 'look', meanSaccadeS: 1.8, rangeRad: 0.8 },
    { id: 'tail', role: 'swing', kind: 'tail', joints: ['tail.0'], naturalHz: 2.4, dampingRatio: 0.35, dragPerS: 2.5 },
  ],
  ranges: { spanScale: [0.5, 2.4], massScale: [0.3, 3.0] },
};

export const TENTACLE_BASE: BodyRecord = (() => {
  const joints: JointRecord[] = [
    { id: 'root', parent: null, restOffsetM: [0, 0, 0.9], restDir: [0, 0, 1], lengthM: 0.38, radiusM: 0.18, massKg: 12, limitsRad: ballLimits(0.4, 0.4, 0.6) },
  ];
  const chains: ChainRecord[] = [];
  for (let arm = 0; arm < 4; arm++) {
    const angle = (arm * Math.PI) / 2;
    const dx = dcos(angle), dy = dsin(angle);
    const ids: string[] = [];
    let parent = 'root';
    for (let seg = 0; seg < 4; seg++) {
      const id = `tentacle.${arm}.${seg}`;
      ids.push(id);
      const off: Vec3 = seg === 0 ? [0.16 * dx, 0.16 * dy, -0.05] : [0.16 * dx, 0.16 * dy, -0.14];
      joints.push({
        id,
        parent,
        restOffsetM: off,
        restDir: vUnit([dx, dy, -0.85]),
        lengthM: 0.22 - 0.02 * seg,
        radiusM: 0.036 - 0.006 * seg,
        limitsRad: ballLimits(0.95, 0.95, 0.95),
      });
      parent = id;
    }
    if (arm === 0) {
      chains.push({ id: `reach.${arm}`, role: 'arm', joints: ids, poleDir: [0, 0, 1], targetKey: 'grasp' });
    } else {
      chains.push({ id: `tentacle.${arm}`, role: 'swing', kind: 'tentacle', joints: ids, naturalHz: 1.3, dampingRatio: 0.4, dragPerS: 2.4, buoyancyShare: 0.7 });
    }
  }
  return {
    id: 'tentacled-dweller',
    material: MATERIALS.vertebrate!,
    trunkHalfLengthM: 0.22,
    trunkHalfWidthM: 0.22,
    bellyClearanceM: 0.35,
    joints,
    chains,
    ranges: { armLengthScale: [0.6, 1.8] },
  };
})();

export const ROVER_BASE: BodyRecord = {
  id: 'wheeled-rover',
  material: MATERIALS.alloy!,
  trunkHalfLengthM: 0.7,
  trunkHalfWidthM: 0.52,
  bellyClearanceM: 0.34,
  joints: [
    { id: 'root', parent: null, restOffsetM: [0, 0, 0.52], restDir: [1, 0, 0], lengthM: 1.4, radiusM: 0.26, massKg: 145, limitsRad: ballLimits(0.35, 0.35, 0.5) },
    { id: 'susp.fl', parent: 'root', restOffsetM: [0.58, 0.48, -0.14], restDir: [0, 0, -1], lengthM: 0.16, radiusM: 0.04, limitsRad: ballLimits(0.25, 0.25, 0.65) },
    {
      id: 'wheel.fl', parent: 'susp.fl', restOffsetM: [0, 0.06, -0.14], restDir: [0, 1, 0], lengthM: 0.12, radiusM: 0.24,
      limitsRad: { min: [-0.1, -1e6, -0.6], max: [0.1, 1e6, 0.6], spinAxis: [0, 1, 0] },
      foot: { soleRadiusM: 0.24, printLengthM: 0.18, grip: 0.9 },
    },
    { id: 'susp.fr', parent: 'root', restOffsetM: [0.58, -0.48, -0.14], restDir: [0, 0, -1], lengthM: 0.16, radiusM: 0.04, limitsRad: ballLimits(0.25, 0.25, 0.65) },
    {
      id: 'wheel.fr', parent: 'susp.fr', restOffsetM: [0, -0.06, -0.14], restDir: [0, -1, 0], lengthM: 0.12, radiusM: 0.24,
      limitsRad: { min: [-0.1, -1e6, -0.6], max: [0.1, 1e6, 0.6], spinAxis: [0, 1, 0] },
      foot: { soleRadiusM: 0.24, printLengthM: 0.18, grip: 0.9 },
    },
    { id: 'susp.rl', parent: 'root', restOffsetM: [-0.58, 0.48, -0.14], restDir: [0, 0, -1], lengthM: 0.16, radiusM: 0.04, limitsRad: ballLimits(0.25, 0.25, 0.1) },
    {
      id: 'wheel.rl', parent: 'susp.rl', restOffsetM: [0, 0.06, -0.14], restDir: [0, 1, 0], lengthM: 0.12, radiusM: 0.24,
      limitsRad: { min: [-0.1, -1e6, -0.1], max: [0.1, 1e6, 0.1], spinAxis: [0, 1, 0] },
      foot: { soleRadiusM: 0.24, printLengthM: 0.18, grip: 0.9 },
    },
    { id: 'susp.rr', parent: 'root', restOffsetM: [-0.58, -0.48, -0.14], restDir: [0, 0, -1], lengthM: 0.16, radiusM: 0.04, limitsRad: ballLimits(0.25, 0.25, 0.1) },
    {
      id: 'wheel.rr', parent: 'susp.rr', restOffsetM: [0, -0.06, -0.14], restDir: [0, -1, 0], lengthM: 0.12, radiusM: 0.24,
      limitsRad: { min: [-0.1, -1e6, -0.1], max: [0.1, 1e6, 0.1], spinAxis: [0, 1, 0] },
      foot: { soleRadiusM: 0.24, printLengthM: 0.18, grip: 0.9 },
    },
    { id: 'mast', parent: 'root', restOffsetM: [0.35, 0.18, 0.22], restDir: [0, 0, 1], lengthM: 0.48, radiusM: 0.035, limitsRad: ballLimits(0.1, 0.4, 1.5) },
    { id: 'cam', parent: 'mast', restOffsetM: [0, 0, 0.48], restDir: [1, 0, 0], lengthM: 0.16, radiusM: 0.06, limitsRad: ballLimits(0.2, 1.1, 2.4) },
  ],
  chains: [
    { id: 'wheel.fl', role: 'wheel', axleJoint: 'wheel.fl', steerJoint: 'susp.fl', suspensionJoint: 'susp.fl', radiusM: 0.24, side: 1, travelM: 0.16 },
    { id: 'wheel.fr', role: 'wheel', axleJoint: 'wheel.fr', steerJoint: 'susp.fr', suspensionJoint: 'susp.fr', radiusM: 0.24, side: -1, travelM: 0.16 },
    { id: 'wheel.rl', role: 'wheel', axleJoint: 'wheel.rl', suspensionJoint: 'susp.rl', radiusM: 0.24, side: 1, travelM: 0.16 },
    { id: 'wheel.rr', role: 'wheel', axleJoint: 'wheel.rr', suspensionJoint: 'susp.rr', radiusM: 0.24, side: -1, travelM: 0.16 },
    { id: 'mast-cam', role: 'look', joints: ['mast', 'cam'], targetKey: 'look', meanSaccadeS: 5.0, rangeRad: 1.4 },
  ],
  ranges: { wheelRadiusScale: [0.7, 1.5], wheelbaseScale: [0.8, 1.4] },
};

export const CRANE_BASE: BodyRecord = {
  id: 'articulated-crane',
  material: MATERIALS.steel!,
  grounded: true,
  trunkHalfLengthM: 0.8,
  trunkHalfWidthM: 0.8,
  bellyClearanceM: 0,
  joints: [
    { id: 'root', parent: null, restOffsetM: [0, 0, 0], restDir: [0, 0, 1], lengthM: 1.2, radiusM: 0.35, massKg: 1200, limitsRad: fixedJointLimits },
    { id: 'turret', parent: 'root', restOffsetM: [0, 0, 1.2], restDir: [0, 0, 1], lengthM: 0.6, radiusM: 0.28, limitsRad: ballLimits(0.02, 0.02, 3.1) },
    { id: 'boom', parent: 'turret', restOffsetM: [0.1, 0, 0.55], restDir: [0.65, 0, 0.76], lengthM: 2.4, radiusM: 0.12, limitsRad: ballLimits(0.05, 1.35, 0.05) },
    { id: 'jib', parent: 'boom', restOffsetM: [1.56, 0, 1.82], restDir: [0.92, 0, -0.39], lengthM: 1.9, radiusM: 0.09, limitsRad: hingePitch(-1.8, 1.1) },
    { id: 'wrist', parent: 'jib', restOffsetM: [1.75, 0, -0.74], restDir: [0, 0, -1], lengthM: 0.35, radiusM: 0.07, limitsRad: ballLimits(0.6, 1.2, 1.2) },
    { id: 'cable.0', parent: 'wrist', restOffsetM: [0, 0, -0.32], restDir: [0, 0, -1], lengthM: 0.55, radiusM: 0.018, limitsRad: ballLimits(0.85, 0.85, 0.4) },
    { id: 'cable.1', parent: 'cable.0', restOffsetM: [0, 0, -0.55], restDir: [0, 0, -1], lengthM: 0.55, radiusM: 0.018, massKg: 35, limitsRad: ballLimits(0.85, 0.85, 0.4) },
  ],
  chains: [
    { id: 'boom-ik', role: 'arm', joints: ['turret', 'boom', 'jib', 'wrist'], poleDir: [0, 0, 1], targetKey: 'grasp', gripperJoint: 'wrist' },
    { id: 'hoist-cable', role: 'swing', kind: 'rope', joints: ['cable.0', 'cable.1'], naturalHz: 0.52, dampingRatio: 0.18, dragPerS: 0.65, windAreaM2: 0.08 },
  ],
  ranges: { boomScale: [0.7, 2.0], cableScale: [0.5, 2.5] },
};

export const LANDER_BASE: BodyRecord = (() => {
  const joints: JointRecord[] = [
    { id: 'root', parent: null, restOffsetM: [0, 0, 1.35], restDir: [0, 0, 1], lengthM: 1.1, radiusM: 0.85, massKg: 620, limitsRad: ballLimits(0.45, 0.45, 3.14) },
  ];
  const chains: ChainRecord[] = [];
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    const cx = dcos(angle), cy = dsin(angle);
    const side: -1 | 1 = cy >= 0 ? 1 : -1;
    const pair = cx >= 0 ? 1 : 0;
    const upperId = `strut.up.${i}`, lowerId = `strut.lo.${i}`, padId = `pad.${i}`;
    joints.push(
      { id: upperId, parent: 'root', restOffsetM: [0.72 * cx, 0.72 * cy, -0.18], restDir: vUnit([0.75 * cx, 0.75 * cy, -0.66]), lengthM: 0.92, radiusM: 0.055, limitsRad: ballLimits(1.2, 1.2, 0.75) },
      { id: lowerId, parent: upperId, restOffsetM: [0.6 * cx, 0.6 * cy, -0.58], restDir: vUnit([0.35 * cx, 0.35 * cy, -0.94]), lengthM: 0.84, radiusM: 0.045, limitsRad: ballLimits(1.4, 1.4, 0.75) },
      {
        id: padId, parent: lowerId, restOffsetM: [0.28 * cx, 0.28 * cy, -0.76], restDir: [0, 0, -1],
        lengthM: 0.08, radiusM: 0.2, limitsRad: ballLimits(0.65, 0.65, 0.4),
        foot: { soleRadiusM: 0.06, printLengthM: 0.4, grip: 0.95, pad: true },
      },
    );
    chains.push({
      id: `lander-leg.${i}`,
      role: 'leg',
      joints: [upperId, lowerId, padId],
      side,
      pair,
      poleDir: [cx, cy, 0.6],
      lander: true,
    });
  }
  return {
    id: 'planetary-lander',
    material: MATERIALS.alloy!,
    trunkHalfLengthM: 0.85,
    trunkHalfWidthM: 0.85,
    bellyClearanceM: 0.55,
    joints,
    chains,
    ranges: { strutScale: [0.8, 1.4], massScale: [0.5, 3.0] },
  };
})();

export const ROPE_BASE: BodyRecord = (() => {
  const segments = 8;
  const segLenM = 0.35;
  const joints: JointRecord[] = [
    { id: 'root', parent: null, restOffsetM: [0, 0, segments * segLenM + 0.2], restDir: [0, 0, -1], lengthM: 0.05, radiusM: 0.03, massKg: 0.5, limitsRad: fixedJointLimits },
  ];
  const ids: string[] = [];
  let parent = 'root';
  for (let i = 0; i < segments; i++) {
    const id = `rope.${i}`;
    ids.push(id);
    joints.push({
      id,
      parent,
      restOffsetM: i === 0 ? [0, 0, -0.05] : [0, 0, -segLenM],
      restDir: [0, 0, -1],
      lengthM: segLenM,
      radiusM: 0.016,
      limitsRad: ballLimits(1.15, 1.15, 0.5),
    });
    parent = id;
  }
  return {
    id: 'hanging-rope',
    material: MATERIALS.hemp!,
    grounded: true,
    trunkHalfLengthM: 0.05,
    trunkHalfWidthM: 0.05,
    bellyClearanceM: 0.2,
    joints,
    chains: [
      { id: 'strand', role: 'swing', kind: 'rope', joints: ids, dampingRatio: 0.12, dragPerS: 0.85, windAreaM2: 0.09 },
    ],
    ranges: { lengthScale: [0.4, 4.0] },
  };
})();

export const BOUGH_TREE_BASE: BodyRecord = {
  id: 'branching-tree',
  material: MATERIALS.wood!,
  grounded: true,
  trunkHalfLengthM: 0.25,
  trunkHalfWidthM: 0.25,
  bellyClearanceM: 0,
  joints: [
    { id: 'root', parent: null, restOffsetM: [0, 0, 0], restDir: [0, 0, 1], lengthM: 2.8, radiusM: 0.22, limitsRad: ballLimits(0.18, 0.18, 0.06) },
    { id: 'trunk.upper', parent: 'root', restOffsetM: [0, 0, 2.8], restDir: [0.04, 0, 0.999], lengthM: 2.4, radiusM: 0.14, limitsRad: ballLimits(0.26, 0.26, 0.1) },
    { id: 'bough.l.0', parent: 'root', restOffsetM: [0, 0.14, 2.6], restDir: [0.18, 0.78, 0.6], lengthM: 1.8, radiusM: 0.075, limitsRad: ballLimits(0.42, 0.42, 0.25) },
    { id: 'bough.l.1', parent: 'bough.l.0', restOffsetM: [0.32, 1.4, 1.08], restDir: [0.25, 0.88, 0.4], lengthM: 1.3, radiusM: 0.04, limitsRad: ballLimits(0.55, 0.55, 0.35) },
    { id: 'bough.r.0', parent: 'root', restOffsetM: [0, -0.14, 2.7], restDir: [-0.15, -0.76, 0.63], lengthM: 1.75, radiusM: 0.072, limitsRad: ballLimits(0.42, 0.42, 0.25) },
    { id: 'bough.r.1', parent: 'bough.r.0', restOffsetM: [-0.26, -1.33, 1.1], restDir: [-0.2, -0.86, 0.47], lengthM: 1.25, radiusM: 0.038, limitsRad: ballLimits(0.55, 0.55, 0.35) },
    { id: 'bough.f.0', parent: 'trunk.upper', restOffsetM: [0.1, 0, 1.6], restDir: [0.76, 0.12, 0.64], lengthM: 1.5, radiusM: 0.055, limitsRad: ballLimits(0.48, 0.48, 0.3) },
  ],
  chains: [
    { id: 'stem', role: 'swing', kind: 'bough', joints: ['root', 'trunk.upper'], windAreaM2: 4.2, dampingRatio: 0.09 },
    { id: 'bough.left', role: 'swing', kind: 'bough', joints: ['bough.l.0', 'bough.l.1'], windAreaM2: 2.6, dampingRatio: 0.14 },
    { id: 'bough.right', role: 'swing', kind: 'bough', joints: ['bough.r.0', 'bough.r.1'], windAreaM2: 2.5, dampingRatio: 0.14 },
    { id: 'bough.front', role: 'swing', kind: 'bough', joints: ['bough.f.0'], windAreaM2: 1.8, dampingRatio: 0.16 },
  ],
  ranges: { heightScale: [0.4, 2.8], crownScale: [0.6, 1.8] },
};

export const MOTION_BASES: Readonly<Record<string, BodyRecord>> = {
  quadruped: QUADRUPED_BASE,
  hexapod: HEXAPOD_BASE,
  biped: BIPED_BASE,
  swimmer: SWIMMER_BASE,
  flyer: WINGED_FLYER_BASE,
  tentacle: TENTACLE_BASE,
  rover: ROVER_BASE,
  crane: CRANE_BASE,
  lander: LANDER_BASE,
  rope: ROPE_BASE,
  tree: BOUGH_TREE_BASE,
};
