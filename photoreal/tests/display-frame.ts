// Self-contained so the same check can run in Playwright and W3C execute/async.
export async function displayFrame(target: string | number) {
  const tick = () => new Promise(requestAnimationFrame);
  const deadline = performance.now() + 90000;
  while (!window.__galaxyRenderer?.gpu.frames || !window.__galaxyViewer) {
    if (performance.now() > deadline) throw Error('No WebGPU frame');
    await tick();
  }
  const renderer = window.__galaxyRenderer;
  const viewer = window.__galaxyViewer;
  let label = String(target);
  if (target === 'Navigate') {
    viewer.setCameraMode('fly');
    const eye = viewer.getState().camera.flyPos!;
    viewer.setCamera({flyPos: eye.map(x => .12 * x / Math.hypot(...eye)) as [number,number,number]});
  } else if (target !== 'default') {
    const {digicam} = window.__interface!;
    const rows = [0, 1, 2, 3].flatMap(tab => digicam.rows({id: 'devices', tab, row: 0, top: 0}));
    if (target === 'library') return {devices: rows.map(row => row.name)};
    const row = typeof target === 'number' ? rows[target] : rows.find(r => r.name === target);
    if (!row) throw Error('Missing device ' + target);
    label = row.name;
    row.run!();
  }
  // Let the session rebind the camera and settle the meter before sampling.
  for (let i=0; i<6; i++) await tick();
  await renderer.waitForGpuIdle();
  const {params,camera,obs} = viewer.getState();
  renderer.render(params,camera,obs,false,false,false,undefined,undefined,true);
  // Copy before presentation expires the drawable. Exclude the HTML controls.
  const canvas = document.querySelector<HTMLCanvasElement>('#galaxy-canvas')!;
  const copy = document.createElement('canvas');
  const w = copy.width = canvas.width, h = copy.height = canvas.height;
  const ctx = copy.getContext('2d')!;
  ctx.drawImage(canvas,0,0);
  const pixels = new Uint32Array(ctx.getImageData(0,0,w,h).data.buffer);
  // Count local variation on both axes. Uniform rectangles can have a
  // large global variance, and a tile crossing one seam still has two colours.
  let varied = 0, tiles = 0;
  for (let y=0; y+16<=h; y+=16) for (let x=0; x+16<=w; x+=16) {
    let dx=0, dy=0;
    for (let j=1; j<16; j++) for (let i=1; i<16; i++) {
      const k=(y+j)*w+x+i;
      if (pixels[k]!==pixels[k-1]) dx++;
      if (pixels[k]!==pixels[k-w]) dy++;
    }
    if (dx>15 && dy>15) varied++;
    tiles++;
  }
  await viewer.readAutoExposureState();
  let invalid = renderer.gpu.nonFiniteCount;
  if (obs.filmDevice && obs.filmDevice!=='telescope') {
    const {data} = await renderer.readFilmTap();
    for (const value of data) if (!Number.isFinite(value)) invalid++;
  }
  return {label,invalid,variation:varied/tiles,device:camera.deviceId,bands:obs.bandIds};
}
