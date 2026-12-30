import { unit, type Vector3 } from '../../../core/math/vec';
import type { ClearScene } from './contract';
import { i32AsF32, u32AsF32, packSignedHalfPair, type PushVector } from './words';

export function writeInterfaces(scene: ClearScene, pushVec4: PushVector, pushMat4: PushVector, mats: number[]) {
  for (let i = 0; i < scene.clearSurfaces.length; i++) {
    const surf = scene.clearSurfaces[i]!;
    const opt = surf.optical;
    const matIdx = mats.length >>> 5;
    const matFlags = (opt.doubleSided ? 1 : 0)
      | (opt.dielectricBoundary ? 2 : 0)
      | (opt.film ? 4 : 0)
      | (opt.diffuseTransmission ? 8 : 0);
    pushMat4(opt.refractiveIndex, opt.asymmetryG, opt.thicknessM, opt.roughness);
    pushMat4(opt.absorptionPerM[0], opt.absorptionPerM[1], opt.absorptionPerM[2], opt.subsurfaceScaleM);
    pushMat4(opt.scatteringPerM[0], opt.scatteringPerM[1], opt.scatteringPerM[2], u32AsF32(matFlags));
    pushMat4(opt.albedo[0], opt.albedo[1], opt.albedo[2], opt.film?.refractiveIndex ?? 1.333);
    pushMat4(opt.metallic[0], opt.metallic[1], opt.metallic[2], opt.film?.extinctionK ?? 0);
    pushMat4(opt.emissionWm2Sr[0], opt.emissionWm2Sr[1], opt.emissionWm2Sr[2], opt.film?.thicknessUm ?? 0);
    pushMat4(
      opt.film?.absorptionPerM[0] ?? 0,
      opt.film?.absorptionPerM[1] ?? 0,
      opt.film?.absorptionPerM[2] ?? 0,
      opt.film?.poreWetness ?? 0,
    );
    pushMat4(
      opt.diffuseTransmission?.[0] ?? 0,
      opt.diffuseTransmission?.[1] ?? 0,
      opt.diffuseTransmission?.[2] ?? 0,
      0,
    );

    const shape = surf.shape;
    const eId = surf.emitterId ?? (opt.emissionWm2Sr.some(x => x > 0) ? scene.light.emitterId(surf.address) : 0);
    const inMed = surf.interiorMediumIndex ?? -1;
    const exMed = surf.exteriorMediumIndex ?? -1;
    const motionWord = surf.motionPx ? packSignedHalfPair(surf.motionPx[0], surf.motionPx[1]) : 0;

    let shapeType = 0;
    let maskMode = 0;
    let hasRelief = 0;
    let hasCap = 0;
    let hasSecAlb = 0;
    let waveSlot = 0;
    let p0: [number, number, number, number] = [0, 0, 0, 0];
    let p1: [number, number, number, number] = [0, 0, 0, 0];
    let p2: [number, number, number, number] = [0, 0, 0, 0];
    let p3: [number, number, number, number] = [0, 0, 0, 0];
    let p4: [number, number, number, number] = [0, 0, 0, 0];
    let p5x = 0;
    let p5y = 0;
    let p5zBits = 0;
    let secAlb: Vector3 = [0, 0, 0];

    if (shape.type === 'quad') {
      shapeType = 0;
      const uAxis = unit(shape.uAxis);
      const vAxis = unit(shape.vAxis);
      p0 = [shape.originM[0], shape.originM[1], shape.originM[2], shape.halfUM];
      p1 = [uAxis[0], uAxis[1], uAxis[2], shape.halfVM];
      p2 = [vAxis[0], vAxis[1], vAxis[2], 0];
      if (shape.waveIndex !== undefined) waveSlot = shape.waveIndex + 1;
      if (shape.relief) {
        hasRelief = 1;
        p3 = [shape.relief.slopeU, shape.relief.slopeV, shape.relief.amplitudeM, shape.relief.scaleM];
        p4 = [shape.relief.secondaryAmpM, shape.relief.secondaryScaleM, shape.relief.ridgeSharpness, shape.relief.colourVariation];
        p5x = shape.relief.wetBandM;
        p5y = shape.relief.wetLevelM;
        p5zBits = shape.relief.seed >>> 0;
        if (shape.relief.secondaryAlbedo) {
          hasSecAlb = 1;
          secAlb = [...shape.relief.secondaryAlbedo];
        }
      } else if (shape.mask && shape.mask.mode !== 'none') {
        maskMode = shape.mask.mode === 'ellipse' ? 1 : shape.mask.mode === 'lobed' ? 2 : shape.mask.mode === 'cluster' ? 3 : 4;
        p3 = [shape.mask.lobeCount, shape.mask.lobeDepth, shape.mask.veinStrength, shape.mask.edgeSoftness];
      }
    } else if (shape.type === 'triangle') {
      shapeType = 1;
      p0 = [shape.aM[0], shape.aM[1], shape.aM[2], 0];
      p1 = [shape.bM[0], shape.bM[1], shape.bM[2], 0];
      p2 = [shape.cM[0], shape.cM[1], shape.cM[2], 0];
    } else if (shape.type === 'sphere' || shape.type === 'cylinder') {
      if (shape.type === 'sphere') {
        shapeType = 2;
        const cap = shape.capAxis ? unit(shape.capAxis) : [0, 0, 1] as Vector3;
        hasCap = shape.capAxis && (shape.capMinCos !== undefined || shape.capMaxCos !== undefined) ? 1 : 0;
        p0 = [shape.centreM[0], shape.centreM[1], shape.centreM[2], shape.radiusM];
        p1 = [cap[0], cap[1], cap[2], shape.capMinCos ?? -2];
        p2 = [shape.capMaxCos ?? 2, shape.oblate ?? 0, shape.bandContrast ?? 0, shape.shellThicknessM ?? 0];
        if (shape.bandSeed !== undefined) p5zBits = shape.bandSeed >>> 0;
        if (shape.secondaryAlbedo) {
          hasSecAlb = 1;
          secAlb = [...shape.secondaryAlbedo];
        }
      } else {
        shapeType = 3;
        const axis = unit(shape.axis);
        p0 = [shape.baseM[0], shape.baseM[1], shape.baseM[2], shape.heightM];
        p1 = [axis[0], axis[1], axis[2], shape.topRadiusM ?? shape.radiusM];
        p2 = [0, 0, 0, shape.radiusM];
      }
      if (shape.crag && shape.crag.amplitudeM > 0) {
        hasRelief = 1;
        p3 = [shape.crag.amplitudeM, shape.crag.scaleM, shape.crag.colourVariation, 0];
        p5zBits = shape.crag.seed >>> 0;
        if (shape.crag.secondaryAlbedo) {
          hasSecAlb = 1;
          secAlb = [...shape.crag.secondaryAlbedo];
        }
      }
    } else {
      shapeType = 4;
      const right = shape.right ? unit(shape.right) : [1, 0, 0] as Vector3;
      const up = shape.up ? unit(shape.up) : [0, 1, 0] as Vector3;
      p0 = [shape.centreM[0], shape.centreM[1], shape.centreM[2], 0];
      p1 = [shape.halfM[0], shape.halfM[1], shape.halfM[2], 0];
      p2 = [right[0], right[1], right[2], 0];
      p3 = [up[0], up[1], up[2], 0];
    }

    const meta = (shapeType & 0xf)
      | ((maskMode & 0xf) << 4)
      | (hasRelief << 8)
      | (hasCap << 9)
      | (hasSecAlb << 10)
      | ((waveSlot & 0xff) << 16);

    pushVec4(p0[0], p0[1], p0[2], p0[3]);
    pushVec4(p1[0], p1[1], p1[2], p1[3]);
    pushVec4(p2[0], p2[1], p2[2], p2[3]);
    pushVec4(p3[0], p3[1], p3[2], p3[3]);
    pushVec4(p4[0], p4[1], p4[2], p4[3]);
    pushVec4(p5x, p5y, u32AsF32(p5zBits), u32AsF32(meta));
    pushVec4(secAlb[0], secAlb[1], secAlb[2], u32AsF32(matIdx));
    pushVec4(u32AsF32(eId), i32AsF32(inMed), i32AsF32(exMed), u32AsF32(motionWord));
  }
}
