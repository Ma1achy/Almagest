import { failed, succeeded, type Result } from '../../../../core/result';
import { cos, sin } from '../../../../core/math/det';
import type { BodyBuildFault, BuilderKind, GrownBody, Turn3, Vec3 } from './types';

export interface ContactKindTag {
  readonly what: string;
  readonly grip?: number;
}

export interface ContactBall extends ContactKindTag {
  readonly form: 'ball';
  readonly c: [number, number, number];
  readonly r: number;
}

export interface ContactCone extends ContactKindTag {
  readonly form: 'cone';
  readonly a: [number, number, number];
  readonly b: [number, number, number];
  readonly ra: number;
  readonly rb: number;
}

export interface ContactBox extends ContactKindTag {
  readonly form: 'box';
  readonly c: [number, number, number];
  readonly turn: [[number, number, number], [number, number, number], [number, number, number]];
  readonly half: [number, number, number];
}

export interface ContactEgg extends ContactKindTag {
  readonly form: 'egg';
  readonly c: [number, number, number];
  readonly turn: [[number, number, number], [number, number, number], [number, number, number]];
  readonly half: [number, number, number];
}

export type ContactSolid = ContactBall | ContactCone | ContactBox | ContactEgg;

export interface ShelterVolume {
  readonly centerM: Vec3;
  readonly horizontalRadiusM: number;
  readonly floorZ: number;
  readonly ceilingZ: number;
  readonly windShieldShare: number;
  readonly sunShadeShare: number;
}

export interface LandformPatch {
  readonly builderKind: BuilderKind;
  readonly centerM: Vec3;
  readonly outerRadiusM: number;
  readonly peakHeightDeltaM: number;
  readonly roughnessM: number;
  readonly grip: number;
  readonly shelter: ShelterVolume;
  heightDeltaAtM(xM: number, yM: number): number;
}

export interface BuilderPlacement {
  readonly positionM?: Vec3;
  readonly yawRad?: number;
}

export interface BuilderShape {
  readonly builderKind: BuilderKind;
  readonly landform: LandformPatch;
  readonly contactSolids: readonly ContactSolid[];
  readonly playerVisible: boolean;
}

function quinticDrop(rShare: number): number {
  const t = Math.min(1, Math.max(0, rShare));
  return 1 - t * t * t * (t * (t * 6 - 15) + 10);
}

function yawTurn(yawRad: number): [[number, number, number], [number, number, number], [number, number, number]] {
  const c = cos(yawRad);
  const s = sin(yawRad);
  return [
    [c, s, 0],
    [-s, c, 0],
    [0, 0, 1],
  ];
}

function placeLocal(local: Vec3, origin: Vec3, yawRad: number): [number, number, number] {
  const c = cos(yawRad);
  const s = sin(yawRad);
  return [
    origin[0] + local[0] * c - local[1] * s,
    origin[1] + local[0] * s + local[1] * c,
    origin[2] + local[2],
  ];
}

export function builderShapeOf(
  body: GrownBody,
  placement: BuilderPlacement = {},
): Result<BuilderShape, BodyBuildFault> {
  const builderKind: BuilderKind | undefined = body.builderKind ?? (
    body.baseId.startsWith('reef-') ? 'coral' : undefined
  );
  if (!builderKind) {
    return failed({
      kind: 'invalid-species',
      speciesId: body.speciesId,
      reason: `species '${body.speciesId}' is not a ground or shelter builder`,
    });
  }

  const origin: Vec3 = placement.positionM ?? [0, 0, 0];
  const yawRad = placement.yawRad ?? 0;
  const turn = yawTurn(yawRad);
  const radiusM = Math.max(0.12, body.lengthM * 0.5);
  const heightM = Math.max(0.06, body.heightM);
  const whatTag = body.playerVisible ? builderKind : 'stone';

  const solids: ContactSolid[] = [];
  let peakHeightDeltaM = heightM;
  let roughnessM = 0.03;
  let grip = 0.85;
  let shelter: ShelterVolume = {
    centerM: [origin[0], origin[1], origin[2] + heightM * 0.35],
    horizontalRadiusM: radiusM * 0.7,
    floorZ: origin[2],
    ceilingZ: origin[2] + heightM * 0.75,
    windShieldShare: 0.6,
    sunShadeShare: 0.65,
  };
  let heightFn = (xM: number, yM: number): number => {
    const r = Math.hypot(xM - origin[0], yM - origin[1]) / radiusM;
    return r >= 1 ? 0 : heightM * quinticDrop(r);
  };

  if (builderKind === 'coral') {
    grip = 0.94;
    roughnessM = Math.max(0.015, heightM * 0.08);
    const isTable = body.baseId.includes('table') || body.baseId.includes('plate');
    if (isTable) {
      solids.push({
        form: 'cone',
        what: whatTag,
        grip,
        a: [origin[0], origin[1], origin[2]],
        b: [origin[0], origin[1], origin[2] + heightM * 0.75],
        ra: radiusM * 0.22,
        rb: radiusM * 0.28,
      });
      solids.push({
        form: 'egg',
        what: whatTag,
        grip,
        c: [origin[0], origin[1], origin[2] + heightM * 0.84],
        turn,
        half: [radiusM, radiusM * 0.94, Math.max(0.03, heightM * 0.16)],
      });
      shelter = {
        centerM: [origin[0], origin[1], origin[2] + heightM * 0.36],
        horizontalRadiusM: radiusM * 0.88,
        floorZ: origin[2],
        ceilingZ: origin[2] + heightM * 0.72,
        windShieldShare: 0.78,
        sunShadeShare: 0.92,
      };
      heightFn = (xM, yM) => {
        const r = Math.hypot(xM - origin[0], yM - origin[1]) / radiusM;
        if (r >= 1.05) return 0;
        const plateau = r < 0.78 ? 1 : quinticDrop((r - 0.78) / 0.27);
        return heightM * plateau;
      };
    } else {
      for (const bone of body.bones.slice(0, 12)) {
        solids.push({
          form: 'cone',
          what: whatTag,
          grip,
          a: placeLocal(bone.startM, origin, yawRad),
          b: placeLocal(bone.endM, origin, yawRad),
          ra: Math.max(0.01, bone.radiusStartM),
          rb: Math.max(0.008, bone.radiusEndM),
        });
      }
      if (solids.length === 0) {
        solids.push({
          form: 'egg',
          what: whatTag,
          grip,
          c: [origin[0], origin[1], origin[2] + heightM * 0.45],
          turn,
          half: [radiusM, radiusM, heightM * 0.55],
        });
      }
    }
  } else if (builderKind === 'mat') {
    peakHeightDeltaM = Math.min(0.35, heightM * 0.45);
    roughnessM = 0.012;
    grip = 0.88;
    solids.push({
      form: 'egg',
      what: whatTag,
      grip,
      c: [origin[0], origin[1], origin[2] + peakHeightDeltaM * 0.45],
      turn,
      half: [radiusM, radiusM, Math.max(0.02, peakHeightDeltaM * 0.55)],
    });
    shelter = {
      centerM: [origin[0], origin[1], origin[2] + peakHeightDeltaM * 0.5],
      horizontalRadiusM: radiusM * 0.92,
      floorZ: origin[2],
      ceilingZ: origin[2] + peakHeightDeltaM,
      windShieldShare: 0.72,
      sunShadeShare: 0.55,
    };
    heightFn = (xM, yM) => {
      const r = Math.hypot(xM - origin[0], yM - origin[1]) / radiusM;
      if (r >= 1) return 0;
      return peakHeightDeltaM * (r < 0.65 ? 1 : quinticDrop((r - 0.65) / 0.35));
    };
  } else if (builderKind === 'float') {
    grip = 0.68;
    roughnessM = 0.04;
    const deckZ = origin[2] + heightM * 0.65;
    solids.push({
      form: 'egg',
      what: whatTag,
      grip,
      c: [origin[0], origin[1], deckZ],
      turn,
      half: [radiusM, radiusM, Math.max(0.05, heightM * 0.35)],
    });
    shelter = {
      centerM: [origin[0], origin[1], origin[2] + heightM * 0.25],
      horizontalRadiusM: radiusM * 0.9,
      floorZ: origin[2] - heightM * 0.35,
      ceilingZ: deckZ - heightM * 0.15,
      windShieldShare: 0.65,
      sunShadeShare: 0.94,
    };
  } else if (builderKind === 'web') {
    grip = 0.62;
    roughnessM = 0.02;
    const spanHalfX = radiusM;
    const spanHalfY = Math.max(0.15, radiusM * 0.48);
    const canopyZ = origin[2] + heightM * 0.82;
    solids.push({
      form: 'box',
      what: whatTag,
      grip,
      c: [origin[0], origin[1], canopyZ],
      turn,
      half: [spanHalfX, spanHalfY, Math.max(0.02, heightM * 0.06)],
    });
    solids.push({
      form: 'cone',
      what: whatTag,
      grip,
      a: placeLocal([-spanHalfX * 0.92, 0, 0], origin, yawRad),
      b: placeLocal([-spanHalfX * 0.92, 0, heightM * 0.82], origin, yawRad),
      ra: Math.max(0.02, radiusM * 0.05),
      rb: Math.max(0.015, radiusM * 0.04),
    });
    solids.push({
      form: 'cone',
      what: whatTag,
      grip,
      a: placeLocal([spanHalfX * 0.92, 0, 0], origin, yawRad),
      b: placeLocal([spanHalfX * 0.92, 0, heightM * 0.82], origin, yawRad),
      ra: Math.max(0.02, radiusM * 0.05),
      rb: Math.max(0.015, radiusM * 0.04),
    });
    shelter = {
      centerM: [origin[0], origin[1], origin[2] + heightM * 0.4],
      horizontalRadiusM: spanHalfX * 0.85,
      floorZ: origin[2],
      ceilingZ: canopyZ,
      windShieldShare: 0.74,
      sunShadeShare: 0.84,
    };
    heightFn = (xM, yM) => {
      const r = Math.hypot(xM - origin[0], yM - origin[1]) / radiusM;
      if (r >= 1) return 0;
      const sag = 0.16 * heightM * (1 - r * r);
      return (heightM * 0.82 - sag) * (r < 0.88 ? 1 : quinticDrop((r - 0.88) / 0.12));
    };
  } else if (builderKind === 'nest') {
    // source: Maiasaura mound nest profile (casts.ts nest r=.95 high=.26): raised outer rim around sheltered central egg bowl
    const rimHeightM = Math.max(0.08, Math.min(1.2, heightM * 0.35));
    peakHeightDeltaM = rimHeightM;
    grip = 0.84;
    roughnessM = 0.025;
    const rimSegments = 8;
    for (let i = 0; i < rimSegments; i++) {
      const a0 = (2 * Math.PI * i) / rimSegments;
      const a1 = (2 * Math.PI * (i + 1)) / rimSegments;
      const ringR = radiusM * 0.76;
      solids.push({
        form: 'cone',
        what: whatTag,
        grip,
        a: placeLocal([ringR * cos(a0), ringR * sin(a0), rimHeightM * 0.48], origin, yawRad),
        b: placeLocal([ringR * cos(a1), ringR * sin(a1), rimHeightM * 0.48], origin, yawRad),
        ra: rimHeightM * 0.52,
        rb: rimHeightM * 0.52,
      });
    }
    solids.push({
      form: 'ball',
      what: whatTag,
      grip,
      c: [origin[0], origin[1], origin[2] + rimHeightM * 0.15],
      r: radiusM * 0.42,
    });
    shelter = {
      centerM: [origin[0], origin[1], origin[2] + rimHeightM * 0.4],
      horizontalRadiusM: radiusM * 0.62,
      floorZ: origin[2] + rimHeightM * 0.08,
      ceilingZ: origin[2] + rimHeightM,
      windShieldShare: 0.88,
      sunShadeShare: 0.45,
    };
    heightFn = (xM, yM) => {
      const r = Math.hypot(xM - origin[0], yM - origin[1]) / radiusM;
      if (r >= 1.15) return 0;
      if (r < 0.55) {
        const bowl = (r / 0.55) * (r / 0.55);
        return rimHeightM * (0.12 + 0.88 * bowl);
      }
      if (r <= 0.82) return rimHeightM;
      return rimHeightM * quinticDrop((r - 0.82) / 0.33);
    };
  }

  void (turn as Turn3);
  return succeeded({
    builderKind,
    landform: {
      builderKind,
      centerM: origin,
      outerRadiusM: radiusM,
      peakHeightDeltaM,
      roughnessM,
      grip,
      shelter,
      heightDeltaAtM: heightFn,
    },
    contactSolids: solids,
    playerVisible: body.playerVisible,
  });
}
