"""Check the three mixed disc and fixed-budget presets outside the golden suite."""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
JEPA = Path(sys.prefix).parent
sys.path.insert(0, str(JEPA / "tools/realism_loop"))
import golden

out = Path(sys.argv[1]).resolve()
out.mkdir(exist_ok=True, parents=True)
jobs = []
for name in ['cartwheel_ring', 'polar_ring', 'jellyfish_rps']:
    jobs.append(dict(id=name, preset=name, surveyPreset='hst_true_halpha',
                     cameraMode='orbit', settleFrames=60, geometryPolicy='literal', echoState=True,
                     obs=dict(autoExposure=False, exposureScale=.2, motionBlurStrength=0),
                     linearWidth=512, linearHeight=512, linearStage='raster',
                     linearOutPath=str(out / (name + '.f32')), pngOutPath=str(out / (name + '.png'))))
spec = out / 'spec.json'
spec.write_text(json.dumps(dict(stateMode='independent', viewportWidth=512, viewportHeight=512, jobs=jobs)))
report = out / 'report.json'
with golden.gpu_lock(golden.GPU_LOCK_PATH, owner='dust fixed roles', stale_sec=float('inf'), backoff_max_sec=3):
    subprocess.run(['node', golden.BATCH_RENDERER, '--web-root', ROOT, spec, report], cwd=JEPA, check=True)
result = json.loads(report.read_text())
if not result['ok'] or result['gpuWarnings']:
    raise RuntimeError('Check batch diagnostics')
for job in jobs:
    image = np.fromfile(job['linearOutPath'], dtype='<f4').reshape(3, 512, 512)
    print(job['id'], golden.image_metrics(image)['flux_1'])
