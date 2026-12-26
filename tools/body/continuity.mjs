import { join } from 'node:path';
import { writeFileSync } from 'node:fs';

export async function continuity(page, out, shot) {
  const names = await page.evaluate(async () => {
    window.__hunt = await import('/tests/body/continuity.ts');
    return window.__hunt.paths;
  });
  const report = {};
  for (const name of names) {
    await page.evaluate(name => {
      const camera = window.__galaxySession.state().camera;
      window.__flight = window.__hunt.flight(name, camera.width, camera.height);
      window.__samples = [];
    }, name);
    for (let i = 0; i <= 32; i++) {
      await page.evaluate(t => {
        const session = window.__galaxySession, { scene, camera } = window.__flight(t);
        window.__before = session.telemetry();
        window.__scene = scene;
        session.setBodies(scene);
        session.setCamera(camera);
      }, i / 32);
      await page.waitForFunction(() => {
        const f = window.__galaxySession.telemetry();
        return f && f !== window.__before && !f.held && f.contents;
      }, null, { timeout: 120000 });
      await page.evaluate(async name => {
        const canvas = document.getElementById('galaxy-canvas');
        const { contents, activeSplatCount } = window.__galaxySession.telemetry();
        const pixels = window.__flightPixels = await globalThis.paced?.pixels?.(canvas);
        const light = pixels ? window.__hunt.pictureLight(name, window.__scene, contents, pixels, canvas.width, canvas.height) : {};
        window.__samples.push({ ...contents, counts: { ...contents.counts, splats: activeSplatCount }, light });
      }, name);
      if (out) await shot(page, join(out, name + '-' + String(i).padStart(3, '0') + '.png'));
    }
    const result = await page.evaluate(name => {
      const expected = window.__hunt.required(name);
      return { samples: window.__samples, issues: window.__hunt.flicker(window.__samples, expected) };
    }, name);
    if (out) writeFileSync(join(out, name + '.json'), JSON.stringify(result, null, 2));
    report[name] = result.issues;
  }
  return report;
}
