export function readyForPicture(e,result) {
  if (!result || result.held || result.preparing) return false;
  const s = e.session;
  const stars = result.activeSplatCount > 0 && !s.obs.shaderDebugMode && !s.debug?.showOctree;
  const bodies = s.renderer.bodies && ![7,8].includes(s.obs.shaderDebugMode);
  if (!result.stands && !stars && !bodies) return false;
  return !(e.trip || e.coming || e.arriving || e.landing || e.onward || s.universe?.travelling);
}

export function preview(session, size, maxGasMapPx, march = 'split') {
  session.applyQualityTier('laptop_32k');
  session.renderer.landLayers = 1;
  session.setObs({freezeDetectorNoise:true,preferHdrDisplay:false,exposureGlide:false});
  const volume = session.renderer.resources.dustVolume;
  volume.kernelSplit = march === 'split' ? true : 'whole';
  const original = volume.setScene.bind(volume);
  const across = Math.ceil(Math.max(size.width,size.height)/2);
  const gasMapPx = Math.min(maxGasMapPx,2 ** Math.ceil(Math.log2(across)));
  volume.setScene = input => original({...input,key:input.key+'|map='+gasMapPx,gasMapPx});
  return {gasMapPx,march,landLayers:session.renderer.landLayers,quality:session.qualityTier};
}

export function levelCounts(cells) {
  const levels = {};
  for (const {level,missing,weight} of cells) {
    const row = levels[level] ??= {count:0};
    row.count++;
    if (missing !== undefined) row.missing = (row.missing ?? 0)+Number(missing);
    if (weight !== undefined) row.weight = (row.weight ?? 0)+weight;
  }
  return {cells:cells.length,levels};
}

export async function waitForEngine(page,url,timeout) {
  await page.goto(url,{waitUntil:'commit',timeout});
  await page.waitForFunction(()=>window.__interface?.digicam.engine || window.__interface?.digicam.fault,null,{timeout});
}
