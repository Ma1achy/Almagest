// Run under Galaxy-JEPA tools.realism_loop.golden.gpu_lock (as in j4-gpu.sh).
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { freePort } from './free-port.mjs';

const server = await createServer({ server: { port: await freePort(), strictPort: true }, envFile: false });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: [
  '--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist',
] });
try {
  const page = await browser.newPage({ viewport: {width: 512,height: 512} });
  page.on('pageerror', console.error);
  page.on('console', m => { if (m.type() === 'error') console.error(m.text()); });
  await page.goto(server.resolvedUrls.local[0]+'?scenario=spiral');
  await page.waitForFunction(() => window.__galaxyRenderer);
  const results = await page.evaluate(async () => {
    const { SplatBufferWriter } = await import('/src/photometric/subsystems/writer.ts');
    const { defaultCamera } = await import('/src/rosse-core/camera.ts');
    const { SplatArchetype, SPLAT_RESIDUAL_FLOATS } = await import('/src/photometric/generated/abi.ts');
    const obs = {
      surveyPreset: 'custom_bands', bandIds: ['sdss.r','sdss.r','sdss.r'],
      bandWavelengthsUm: [.618,.618,.618], redshiftZ: 0, distanceMpc: 100,
      enableDust: false, presentMode: 2, provenanceFilter: -1,
    };
    const size = 512;
    async function measure(point, zoom, distance) {
      const writer = new SplatBufferWriter(1);
      writer.emit({
        x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, u0: 8, u1: 0,
        dustOrNeb: 0, microDetail: 0, clsId: 0, component: 1, tauV0: 0, seedId: 719,
        sx: distance ? 1 : .008, sy: distance ? 1 : .008, sz: .008, lum1e6Lsun: 400,
        archetype: point ? SplatArchetype.POINT_STAR : SplatArchetype.DIFFUSE_STELLAR,
      });
      const camera = { ...defaultCamera(size,size), inclDeg: 0, azDeg: 0, paDeg: 0,
        baseScale256: 10, zoom, orbitDistance: 100000, ...(distance ? {mode:'fly', flyPos:[0,0,distance],flyQuat:[0,0,0,1]} : {}) };
      const data = await window.__galaxyRenderer.renderFixtureLinearReadback({
        numSplats: 1, splatsBytes: new Uint8Array(writer.buf.buffer),
        residualsBytes: new Uint8Array(SPLAT_RESIDUAL_FLOATS * 4), obs, camera, rasterMode:'physical',
      });
      let sum = 0;
      for (let i=0;i<size*size;i++) {
        if (distance && !point && (Math.abs(i%size-size/2+.5)>2 || Math.abs(Math.floor(i/size)-size/2+.5)>2)) continue;
        sum += data[i];
      }
      return sum;
    }
    const report = [];
    for (const point of [false,true]) {
      const sweep = [];
      for (const z of [.05,.1,.25,.5,1,2,4,8,16,32,64,128,256,300]) sweep.push(await measure(point,z));
      const near = await measure(point,1,4), far = await measure(point,1,8);
      report.push({point,sweep,spread: Math.max(...sweep)/Math.min(...sweep)-1, near,far,ratio:near/far});
    }
    return report;
  });
  console.log(results);
  writeFileSync(process.argv[2]+'/gpu.json',JSON.stringify(results,null,2));
  await page.reload();
  await page.waitForFunction(() => window.__galaxyViewer);
  await page.evaluate(() => {
    const v = window.__galaxyViewer;
    v.setGuiVisible(false);
    v.setObs({cameraPreset:'ideal_space',enableDeepField:false,enableForegroundStars:false,autoExposure:false,freezeDetectorNoise:true});
    v.setCamera({inclDeg:22,azDeg:18,paDeg:0,zoom:1.05,baseScale256:75.9375,panGal:[0,0,0]});
  });
  const flight = [];
  for (let i=0;i<6;i++) {
    flight.push(await page.evaluate(async step => {
      const {zoomOrbitAtScreenPoint} = await import('/src/rosse-core/camera.ts');
      const v = window.__galaxyViewer;
      const {camera} = v.getState();
      if (step) zoomOrbitAtScreenPoint(camera,2,310,258,window.__galaxyRenderer.getStructureAnchors());
      v.setContinuousRender(true);
      for (let j=0;j<12;j++) await new Promise(requestAnimationFrame);
      return {distance:camera.orbitDistance,zoom:camera.zoom,f:camera.focalLength_mm};
    },i));
    await page.locator('#galaxy-canvas').screenshot({path:process.argv[2]+'/flight-'+i+'.png'});
  }
  writeFileSync(process.argv[2]+'/flight.json',JSON.stringify(flight,null,2));
  for (const row of results) {
    assert(row.spread < .01 && Math.abs(row.ratio/(row.point ? 4 : 1)-1)<.01);
  }
} finally {
  await browser.close();
  await server.close();
}
