import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function flightJob(options) {
  const job = { id: 'flight', march: false, width: 1920, height: 1080, flight: { fps: 30 } };
  for (const arg of options) {
    const pair = /^--(fps|width|height)=(\d+)$/.exec(arg);
    if (!pair || !Number.isSafeInteger(+pair[2]) || !+pair[2]) throw Error(`Invalid option ${arg}`);
    const [, key, value] = pair;
    if (key === 'fps') job.flight.fps = Number(value);
    else {
      if (+value < 256 || +value % 2) throw Error(`Choose an even ${key} of at least 256 pixels`);
      job[key] = Number(value);
    }
  }
  return job;
}

export function startFlight() {
  window.__beforeFrames = s => {
    s.setScene({ preset: 'milky_way' });
    s.setInstrument({ obs: { freezeDetectorNoise: true, preferHdrDisplay: false, shaderDebugMode: 7, presentMode: 1 } });
  };
}

export async function recordFlight(page, flight, width, height, directory, shot) {
  const total = await page.evaluate(async options => {
    const s = window.__galaxySession;
    const [{ createFlightPath }, { galaxyScale }, { jumped }] = await Promise.all([
      import('/src/proof/flight-path.ts'), import('/src/photometric/scene/units.ts'), import('/src/core/camera.ts'),
    ]);
    const path = createFlightPath({ ...options, kpcPerUnit: galaxyScale(s.state().params) });
    const cam = path.createCamera();
    s.frameSeconds(1 / path.fps);
    window.__flightStep = i => {
      const before = structuredClone(cam);
      const step = path.step(cam, i);
      if (i && jumped(before, cam, path.frames())) throw Error(`Camera cut at frame ${i}`);
      s.setBodies(path.scene);
      s.setCamera(structuredClone(cam));
      return { frame: i, moment: String(step.moment), elapsedS: step.elapsedS, stage: step.stage, walkedM: step.walkedM };
    };
    return path.totalFrames;
  }, { ...flight, width, height });

  const lines = directory && join(directory, 'frames.jsonl');
  if (lines) writeFileSync(lines, '');
  for (let i = 0; i <= total; i++) {
    const step = await page.evaluate(frame => window.__flightStep(frame), i);
    await page.waitForFunction(moment => {
      const s = window.__galaxySession;
      return s.atRest() && s.readout()?.moment === moment && globalThis.__landReady === true;
    }, step.moment, { timeout: 300000 });
    const row = await page.evaluate(async () => {
      const s = window.__galaxySession;
      await s.renderer.waitForGpuIdle();
      await s.renderer.submittedTimings;
      return s.readout();
    });
    if (!row || row.moment !== step.moment || !row.patchTotal || row.failedPages) {
      throw Error(`Incomplete flight frame ${i}`);
    }
    if (directory) {
      await shot(page, join(directory, `${String(i).padStart(5, '0')}.png`), false);
      appendFileSync(lines, JSON.stringify({ ...step, ...row }) + '\n');
    }
  }
  return total + 1;
}
