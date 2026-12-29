import type { MatterKind, InsideProfile } from '../../../makers/cosmos/interiors/face';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { FlatScene, type FlatPoint } from '../debug-picture/scene';
import { addOffset } from './basis';

// source: ABGR 32-bit packed flat colours (0xAABBGGRR) per physical interior substance
export const MATTER_FLAT_COLOUR: Readonly<Record<MatterKind, number>> = {
  'iron-nickel': 0xffb8d4e8,
  iron: 0xffb8d4e8,
  'iron-alloy': 0xff5ca0f0,
  'silicate-perovskite': 0xff3658c4,
  'silicate-rock': 0xff447a9e,
  'basalt-granite': 0xff6e7682,
  'water-ocean': 0xffd4781c,
  'ice-ih': 0xfff8ebd2,
  'high-pressure-ice': 0xffe0b878,
  'metallic-hydrogen': 0xffd088b4,
  'molecular-hydrogen': 0xff88b4e8,
  'cloud-deck': 0xffb6dcf5,
  'hydrogen-plasma': 0xff48b8ff,
  'helium-core': 0xff70ecff,
  'carbon-oxygen-degenerate': 0xfff5e6c8,
  'neutron-crust': 0xffd8c4b0,
  'nuclear-pasta': 0xffb078e0,
  'neutron-superfluid': 0xffff68a8,
  'vacuum-horizon': 0xff18141c,
};

export interface CoreCutOptions {
  readonly centerM?: Vector3;
  readonly arcSegments?: number;
  readonly showWireGlobe?: boolean;
}

export interface CoreCutCounts {
  readonly triangles: number;
  readonly lines: number;
  readonly zonesDrawn: number;
}

export function drawCoreCut(
  out: FlatScene,
  frame: number,
  profile: InsideProfile,
  options: CoreCutOptions = {},
): CoreCutCounts {
  const center: Vector3 = options.centerM ?? [0, 0, 0];
  const segs = Math.max(8, options.arcSegments ?? 24);
  const meanR = Math.max(1e-3, profile.shape.meanRadiusM);
  const eqScale = profile.shape.equatorialRadiusM / meanR;
  const polScale = profile.shape.polarRadiusM / meanR;

  let triangles = 0;
  let lines = 0;
  let zonesDrawn = 0;

  const pointOnMeridian = (r: number, thetaFromNorth: number, azimuthRad: number): FlatPoint => {
    const sinT = Math.sin(thetaFromNorth);
    const cosT = Math.cos(thetaFromNorth);
    const rho = r * eqScale * sinT;
    return addOffset(center, rho * Math.cos(azimuthRad), rho * Math.sin(azimuthRad), r * polScale * cosT);
  };

  const pointOnEquator = (r: number, azimuthRad: number): FlatPoint =>
    addOffset(center, r * eqScale * Math.cos(azimuthRad), r * eqScale * Math.sin(azimuthRad), 0);

  for (const zone of profile.zones) {
    const rIn = Math.max(0, zone.innerRadiusM);
    const rOut = zone.outerRadiusM;
    if (rOut <= rIn) continue;
    zonesDrawn++;
    const colour = MATTER_FLAT_COLOUR[zone.matter];

    for (const cutAzimuth of [0, 0.5 * Math.PI]) {
      for (let i = 0; i < segs; i++) {
        const th0 = (Math.PI * i) / segs;
        const th1 = (Math.PI * (i + 1)) / segs;
        const out0 = pointOnMeridian(rOut, th0, cutAzimuth);
        const out1 = pointOnMeridian(rOut, th1, cutAzimuth);
        if (rIn <= 1e-6 * meanR) {
          out.triangle(frame, center, out0, out1, colour);
          triangles++;
        } else {
          const in0 = pointOnMeridian(rIn, th0, cutAzimuth);
          const in1 = pointOnMeridian(rIn, th1, cutAzimuth);
          out.triangle(frame, in0, out0, out1, colour);
          out.triangle(frame, in0, out1, in1, colour);
          triangles += 2;
        }
        out.line(frame, out0, out1, 0xb8ffffff);
        lines++;
      }
    }

    const eqSegs = Math.max(6, Math.floor(segs / 2));
    for (let i = 0; i < eqSegs; i++) {
      const az0 = (0.5 * Math.PI * i) / eqSegs;
      const az1 = (0.5 * Math.PI * (i + 1)) / eqSegs;
      const out0 = pointOnEquator(rOut, az0);
      const out1 = pointOnEquator(rOut, az1);
      if (rIn <= 1e-6 * meanR) {
        out.triangle(frame, center, out0, out1, colour);
        triangles++;
      } else {
        const in0 = pointOnEquator(rIn, az0);
        const in1 = pointOnEquator(rIn, az1);
        out.triangle(frame, in0, out0, out1, colour);
        out.triangle(frame, in0, out1, in1, colour);
        triangles += 2;
      }
      out.line(frame, out0, out1, 0xb8ffffff);
      lines++;
    }
  }

  if (options.showWireGlobe !== false) {
    const wireColour = 0x58e2e8f0;
    const latRings = [-0.35 * Math.PI, 0, 0.35 * Math.PI];
    for (const lat of latRings) {
      const th = 0.5 * Math.PI - lat;
      const spanSteps = segs * 2;
      for (let i = 0; i < spanSteps; i++) {
        const az0 = 0.5 * Math.PI + (1.5 * Math.PI * i) / spanSteps;
        const az1 = 0.5 * Math.PI + (1.5 * Math.PI * (i + 1)) / spanSteps;
        out.line(frame, pointOnMeridian(meanR, th, az0), pointOnMeridian(meanR, th, az1), wireColour);
        lines++;
      }
    }
  }

  return { triangles, lines, zonesDrawn };
}
