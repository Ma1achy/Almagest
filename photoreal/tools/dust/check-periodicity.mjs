// Run against a local production preview. The reference limits travel with
// periodicity.py so the gate does not need a PHANGS download or network.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const url = new URL('/headless.html', process.argv[2] ?? 'http://127.0.0.1:4173');
const dir = mkdtempSync(join(tmpdir(), 'dust-spectra-'));
try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
    await page.goto(url.href);
    await page.waitForFunction(() => window.__galaxySession?.telemetry());
    for (const preset of ['spiral', 'barred']) {
      const data = await page.evaluate(async preset => {
        const session = window.__galaxySession;
        if (session.backend !== 'webgpu') throw Error(session.backend);
        session.setScene({ preset });
        session.setCamera({ inclDeg: preset === 'spiral' ? 44.7 : 24, paDeg: 0, azDeg: 0, panGal: [0, 0, 0] });
        session.setInstrument({ obs: {
          cameraPreset: 'ideal_space', redshiftZ: 0, distanceMpc: 15.77, enableDeepField: false, enableForegroundStars: false,
        } });
        return (await session.readback({
          stage: 'tauV', width: 900, height: 900, geometryPolicy: 'literal', pixelScaleArcsec: .2,
        })).b64;
      }, preset);
      writeFileSync(join(dir, preset + '.tauV'), Buffer.from(data, 'base64'));
    }
  } finally {
    await browser.close();
  }
  const check = fileURLToPath(new URL('./periodicity.py', import.meta.url));
  const result = spawnSync('python3', [check, dir, ''], { stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
