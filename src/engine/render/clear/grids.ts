import { unit } from '../../../core/math/vec';
import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import type { ClearScene } from './contract';
import { i32AsF32, u32AsF32, type PushChunk } from './words';
import { CAUSTIC_MEAN } from './caustic-net';

interface Grids {
  wavePagesOff: number;
  wavePageCount: number;
  foamLaceOff: number;
  causticNetOff: number;
  lightFieldOff: number;
  sdfBricksOff: number;
  sdfBrickCount: number;
  rippleTileOff: number;
}

export function writeGrids(scene: ClearScene, lampCount: number, nextVec4: () => number,
  pushFloat4Chunk: PushChunk, pushRgbToVec4Chunk: (rgb: Float32Array, scaleFactor: number) => number): Answer<Grids> {
  let wavePagesOff = 0;
  let foamLaceOff = 0;
  const wavePageCount = scene.wavePages?.pages.length ?? 0;
  if (scene.wavePages && wavePageCount > 0) {
    const wp = scene.wavePages;
    wavePagesOff = nextVec4();
    const dirVec4s = 2 + 2 * wavePageCount;
    const dirBuf = new Float32Array(dirVec4s * 4);
    dirBuf[0] = wp.baseSlopeVar; dirBuf[1] = wp.foamStrength; dirBuf[2] = u32AsF32(wp.foamSeed >>> 0); dirBuf[3] = 0;
    dirBuf[4] = wp.foamAlbedo[0]!; dirBuf[5] = wp.foamAlbedo[1]!; dirBuf[6] = wp.foamAlbedo[2]!; dirBuf[7] = wp.meniscusHeightM;
    let cursor = wavePagesOff + dirVec4s;
    for (let p = 0; p < wavePageCount; p++) {
      const page = wp.pages[p]!;
      let maxH = 0.04;
      for (let i = 0; i < page.data.length; i += 4) maxH = Math.max(maxH, Math.abs(page.data[i]!));
      const base = (2 + 2 * p) * 4;
      const dataOff = cursor;
      cursor += (page.data.length + 3) >>> 2;
      const foamOff = page.foamLife ? cursor : 0;
      if (page.foamLife) cursor += (page.foamLife.length + 3) >>> 2;
      dirBuf[base] = u32AsF32(page.size); dirBuf[base + 1] = page.centreU; dirBuf[base + 2] = page.centreV; dirBuf[base + 3] = page.halfM;
      dirBuf[base + 4] = u32AsF32(dataOff); dirBuf[base + 5] = maxH * 1.15; dirBuf[base + 6] = u32AsF32(foamOff); dirBuf[base + 7] = 0;
    }
    pushFloat4Chunk(dirBuf);
    for (const page of wp.pages) {
      pushFloat4Chunk(page.data);
      if (page.foamLife) pushFloat4Chunk(page.foamLife);
    }
    if (wp.foamLace) {
      const lace = wp.foamLace;
      const mipCount = lace.mips.length;
      foamLaceOff = nextVec4();
      const laceHdrVec4s = 1 + mipCount;
      const laceHdr = new Float32Array(laceHdrVec4s * 4);
      let lc = foamLaceOff + laceHdrVec4s;
      const levelOff = lc;
      lc += (lace.levelTable.length + 3) >>> 2;
      laceHdr[0] = u32AsF32(lace.size);
      laceHdr[1] = u32AsF32(mipCount);
      laceHdr[2] = u32AsF32(levelOff);
      laceHdr[3] = 0;
      for (let mi = 0; mi < mipCount; mi++) {
        const mip = lace.mips[mi]!;
        const mb = (1 + mi) * 4;
        laceHdr[mb] = u32AsF32(mip.size);
        laceHdr[mb + 1] = u32AsF32(lc);
        lc += (mip.data.length + 3) >>> 2;
      }
      pushFloat4Chunk(laceHdr);
      pushFloat4Chunk(lace.levelTable);
      for (const mip of lace.mips) pushFloat4Chunk(mip.data);
    }
  }

  let causticNetOff = 0;
  if (scene.causticNet) {
    const cn = scene.causticNet;
    const net = cn.net;
    const east = unit(cn.east);
    const north = unit(cn.north);
    const up = unit(cn.up);
    causticNetOff = nextVec4();
    const volCount = net.volSheets.length;
    const vol0 = net.volSheets[0];
    const hdr = new Float32Array(11 * 4);
    let cursor = causticNetOff + 11;
    const nearDataOff = cursor; cursor += (net.nearSheet.data.length + 3) >>> 2;
    const nearDepthOff = cursor; cursor += (net.nearDepthSheet.data.length + 3) >>> 2;
    const farDataOff = cursor; cursor += (net.farSheet.data.length + 3) >>> 2;
    const farDepthOff = cursor; cursor += (net.farDepthSheet.data.length + 3) >>> 2;
    const volDataOff = cursor;

    hdr[0] = net.leanUV[0]; hdr[1] = net.leanUV[1]; hdr[2] = u32AsF32(volCount); hdr[3] = CAUSTIC_MEAN;
    hdr[4] = cn.originM[0]; hdr[5] = cn.originM[1]; hdr[6] = cn.originM[2]; hdr[7] = cn.surfaceOffsetM;
    hdr[8] = east[0]; hdr[9] = east[1]; hdr[10] = east[2]; hdr[11] = 0;
    hdr[12] = north[0]; hdr[13] = north[1]; hdr[14] = north[2]; hdr[15] = 0;
    hdr[16] = up[0]; hdr[17] = up[1]; hdr[18] = up[2]; hdr[19] = 0;
    hdr[20] = u32AsF32(net.nearSheet.size); hdr[21] = net.nearSheet.centreU; hdr[22] = net.nearSheet.centreV; hdr[23] = net.nearSheet.halfM;
    hdr[24] = u32AsF32(nearDataOff); hdr[25] = u32AsF32(net.nearDepthSheet.size); hdr[26] = net.nearDepthSheet.halfM; hdr[27] = u32AsF32(nearDepthOff);
    hdr[28] = u32AsF32(net.farSheet.size); hdr[29] = net.farSheet.centreU; hdr[30] = net.farSheet.centreV; hdr[31] = net.farSheet.halfM;
    hdr[32] = u32AsF32(farDataOff); hdr[33] = u32AsF32(net.farDepthSheet.size); hdr[34] = net.farDepthSheet.halfM; hdr[35] = u32AsF32(farDepthOff);
    hdr[36] = u32AsF32(vol0?.size ?? 0); hdr[37] = vol0?.centreU ?? 0; hdr[38] = vol0?.centreV ?? 0; hdr[39] = vol0?.halfM ?? 1;
    hdr[40] = u32AsF32(volDataOff);
    if (volCount >= 2) {
      const firstM = net.volDepthsM[0]!;
      const ratio = net.volDepthsM[1]! / firstM;
      if (net.volDepthsM.length !== volCount || !(firstM > 0 && ratio > 1 && Number.isFinite(ratio))) {
        return failed({ kind: 'outside-law', law: 'clear-caustics', says: 'Give each beam sheet one positive depth in increasing geometric order.' });
      }
      hdr[41] = firstM;
      hdr[42] = ratio;
    }
    pushFloat4Chunk(hdr);
    pushFloat4Chunk(net.nearSheet.data);
    pushFloat4Chunk(net.nearDepthSheet.data);
    pushFloat4Chunk(net.farSheet.data);
    pushFloat4Chunk(net.farDepthSheet.data);
    for (const vs of net.volSheets) pushFloat4Chunk(vs.data);
  }

  let lightFieldOff = 0;
  if (scene.lightField) {
    const lf = scene.lightField;
    const f = lf.field;
    const east = unit(lf.east);
    const north = unit(lf.north);
    const up = unit(lf.up);
    const layers = f.depthLayersM.length;
    const dirCount = f.polarBins * f.azimuthBins;
    const wideRgb = f.water.bands.toLinearRgb(f.water.wideExtinctionPerM);
    const beamRgb = f.water.bands.toLinearRgb(f.water.beamExtinctionPerM);
    const turnOff = pushRgbToVec4Chunk(f.turnRgbPerMSr, 1);
    // source: dive/trace.rs water_ray, nine optical depths in the clearest band, bounded by FAR and the unlit range.
    const clearestPerM = Math.max(0.05, Math.min(9, ...f.water.wideExtinctionPerM));
    const reachM = Math.min(scene.causticNet || lampCount > 0 ? 140 : 60, 9 / clearestPerM);
    lightFieldOff = nextVec4();
    let cursor = lightFieldOff + 9;
    const depthOff = cursor; cursor += (layers + 3) >>> 2;
    const turnedOff = cursor; cursor += layers * dirCount;
    const alongOff = cursor; cursor += layers * dirCount;
    const cubeOff = cursor;

    const hdr = new Float32Array(9 * 4);
    const particles = f.water.bands.toLinearRgb(f.water.particulatePerM);
    hdr.set(particles.map(k => k * (1 - f.water.phase.forwardCutShare)), 28);
    hdr.set(f.water.bands.toLinearRgb(f.water.molecularPerM), 32);
    hdr[35] = f.iceCovered ? 1 : 0;
    hdr[0] = u32AsF32(layers); hdr[1] = u32AsF32(f.polarBins); hdr[2] = u32AsF32(f.azimuthBins); hdr[3] = lf.surfaceOffsetM;
    hdr[4] = east[0]; hdr[5] = east[1]; hdr[6] = east[2]; hdr[7] = lf.radianceScale;
    hdr[8] = north[0]; hdr[9] = north[1]; hdr[10] = north[2]; hdr[11] = u32AsF32(turnOff);
    hdr[12] = up[0]; hdr[13] = up[1]; hdr[14] = up[2]; hdr[15] = i32AsF32(lf.mediumIndex);
    hdr[16] = Math.max(1e-4, wideRgb[0]!); hdr[17] = Math.max(1e-4, wideRgb[1]!); hdr[18] = Math.max(1e-4, wideRgb[2]!); hdr[19] = reachM;
    hdr[20] = Math.max(1e-4, beamRgb[0]!); hdr[21] = Math.max(1e-4, beamRgb[1]!); hdr[22] = Math.max(1e-4, beamRgb[2]!); hdr[23] = f.turnRgbPerMSr.length / 3;
    hdr[24] = u32AsF32(depthOff); hdr[25] = u32AsF32(turnedOff); hdr[26] = u32AsF32(alongOff); hdr[27] = u32AsF32(cubeOff);
    pushFloat4Chunk(hdr);
    pushFloat4Chunk(f.depthLayersM);
    pushRgbToVec4Chunk(f.turnedRgb, lf.radianceScale);
    pushRgbToVec4Chunk(f.alongRgb, lf.radianceScale);
    pushRgbToVec4Chunk(f.cubeRgb, lf.radianceScale);
  }

  let sdfBricksOff = 0;
  const sdfBrickCount = scene.sdfBricks.length;
  if (sdfBrickCount > 0) {
    sdfBricksOff = nextVec4();
    const dirVec4s = sdfBrickCount * 10;
    const dirBuf = new Float32Array(dirVec4s * 4);
    let cursor = sdfBricksOff + dirVec4s;
    for (let bi = 0; bi < sdfBrickCount; bi++) {
      const br = scene.sdfBricks[bi]!;
      const [nx, ny, nz] = br.dims;
      if (br.distances.length !== nx * ny * nz) {
        return failed({ kind: 'outside-law', law: 'clear-grid', says: 'Supply one signed distance per grid sample.' });
      }
      const flags = ((br.subsurfaceScaleM ?? 0) > 0 ? 1 : 0)
        | (br.twoSidedBackTrans ? 2 : 0)
        | (br.detailAmpM > 0 ? 4 : 0)
        | (br.coefficientsPerM ? 8 : 0);
      const base = bi * 40;
      const distOff = cursor;
      cursor += (br.distances.length + 3) >>> 2;
      const colorOff = br.colorRgb8 || br.coefficientsPerM ? cursor : 0;
      if (br.coefficientsPerM) {
        if (br.colorRgb8 || br.coefficientsPerM.length !== nx * ny * nz * 4) {
          return failed({ kind: 'outside-law', law: 'clear-grid', says: 'Give each sample either one colour or four optical coefficients.' });
        }
        cursor += br.coefficientsPerM.length / 4;
      }
      if (br.colorRgb8) cursor += (br.colorRgb8.length + 3) >>> 2;
      dirBuf[base] = br.leastM[0]; dirBuf[base + 1] = br.leastM[1]; dirBuf[base + 2] = br.leastM[2]; dirBuf[base + 3] = br.cellM;
      dirBuf[base + 4] = u32AsF32(nx); dirBuf[base + 5] = u32AsF32(ny); dirBuf[base + 6] = u32AsF32(nz); dirBuf[base + 7] = u32AsF32(distOff);
      dirBuf[base + 8] = br.detailAmpM; dirBuf[base + 9] = br.detailScaleM; dirBuf[base + 10] = u32AsF32(br.detailSeed >>> 0); dirBuf[base + 11] = br.roughness;
      dirBuf[base + 12] = br.primaryAlbedo[0]!; dirBuf[base + 13] = br.primaryAlbedo[1]!; dirBuf[base + 14] = br.primaryAlbedo[2]!; dirBuf[base + 15] = br.wetShare;
      dirBuf[base + 16] = br.secondaryAlbedo[0]!; dirBuf[base + 17] = br.secondaryAlbedo[1]!; dirBuf[base + 18] = br.secondaryAlbedo[2]!; dirBuf[base + 19] = i32AsF32(br.exteriorMediumIndex ?? -1);
      dirBuf[base + 20] = br.accentAlbedo[0]!; dirBuf[base + 21] = br.accentAlbedo[1]!; dirBuf[base + 22] = br.accentAlbedo[2]!; dirBuf[base + 23] = br.subsurfaceScaleM ?? 0;
      dirBuf[base + 24] = br.absorptionPerM?.[0] ?? 0; dirBuf[base + 25] = br.absorptionPerM?.[1] ?? 0; dirBuf[base + 26] = br.absorptionPerM?.[2] ?? 0; dirBuf[base + 27] = u32AsF32(flags);
      dirBuf[base + 28] = br.scatteringPerM?.[0] ?? 0; dirBuf[base + 29] = br.scatteringPerM?.[1] ?? 0; dirBuf[base + 30] = br.scatteringPerM?.[2] ?? 0; dirBuf[base + 31] = br.asymmetryG ?? 0.72;
      dirBuf[base + 32] = br.twoSidedBackTrans?.[0] ?? 0; dirBuf[base + 33] = br.twoSidedBackTrans?.[1] ?? 0; dirBuf[base + 34] = br.twoSidedBackTrans?.[2] ?? 0; dirBuf[base + 35] = br.refractiveIndex ?? 1.31;
      dirBuf[base + 36] = br.leastM[0] + (nx - 1) * br.cellM; dirBuf[base + 37] = br.leastM[1] + (ny - 1) * br.cellM; dirBuf[base + 38] = br.leastM[2] + (nz - 1) * br.cellM; dirBuf[base + 39] = u32AsF32(colorOff);
    }
    pushFloat4Chunk(dirBuf);
    for (const br of scene.sdfBricks) {
      pushFloat4Chunk(br.distances);
      if (br.coefficientsPerM) pushFloat4Chunk(br.coefficientsPerM);
      if (br.colorRgb8) {
        pushFloat4Chunk(new Float32Array(br.colorRgb8.buffer, br.colorRgb8.byteOffset, br.colorRgb8.length));
      }
    }
  }

  let rippleTileOff = 0;
  if (scene.rippleTile) {
    const rt = scene.rippleTile;
    const t = rt.tile;
    rippleTileOff = nextVec4();
    const hdr = new Float32Array(8);
    hdr[0] = u32AsF32(t.size); hdr[1] = t.waves; hdr[2] = rt.amplitudeM; hdr[3] = rt.wavelengthM;
    hdr[4] = rt.dirU; hdr[5] = rt.dirV; hdr[6] = 0; hdr[7] = 0;
    pushFloat4Chunk(hdr);
    const n2 = t.size * t.size;
    const pairBuf = new Float32Array(n2 * 2);
    for (let i = 0; i < n2; i++) {
      pairBuf[2 * i] = t.real[i]!;
      pairBuf[2 * i + 1] = t.imag[i]!;
    }
    pushFloat4Chunk(pairBuf);
  }
  return succeeded({ wavePagesOff, wavePageCount, foamLaceOff, causticNetOff, lightFieldOff, sdfBricksOff, sdfBrickCount, rippleTileOff });
}
