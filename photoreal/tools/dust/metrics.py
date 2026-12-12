"""Use the golden runner's scene definitions, independent pages and GPU lock."""
import json
from pathlib import Path
import subprocess
import sys

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
JEPA = Path(sys.prefix).parent
sys.path.insert(0, str(JEPA / 'tools/realism_loop'))
import golden


def morphology_jobs(out, size):
    # Keep the golden inclination for comparisons. Extra plan views separate
    # the bar-end join and the nuclear ring that overlap in projection.
    for name, zoom in [('gz2_spiral', None), ('bar_plan', 0.62), ('bar_core', 3)]:
        directory = out / name
        directory.mkdir(exist_ok=True)
        job = dict(id=name, preset='gz2_spiral', surveyPreset='hst_true_halpha',
                   cameraMode='orbit', settleFrames=60, geometryPolicy='literal', echoState=True,
                   linearWidth=size, linearHeight=size, pngOutPath=str(directory / 'display.png'))
        if zoom is not None:
            job.update(preset='barred', params=dict(seed=1300),
                       obs=dict(autoExposure=False, exposureScale=0.2, motionBlurStrength=0),
                       camera=dict(inclDeg=0, azDeg=0, paDeg=0, zoom=zoom, persp=0,
                                   panGal=[0, 0, 0], autoPersp=True))
        yield job


def render(out, morphology=False):
    cfg = golden.load_config()
    names = {'spiral_edgeon', 'spiral_faceon', 's5_towards_centre',
             'survey_hst', 'survey_jwst', 's3_arm_segment'}
    if morphology:
        names.add('barred')
    jobs = [j for j in golden.build_jobs(cfg, golden.load_checkpoints(), out)
            if j['id'] in {name + ':raster' for name in names}]
    assert len(jobs) == len(names)
    if morphology:
        jobs.extend(morphology_jobs(out, cfg.resolution))
    close = []
    for angle in (84, 87, 88):
        name = f'base_i{angle}'
        close.append(dict(id=name, preset='spiral', surveyPreset='hst_true_halpha',
                          params=dict(seed=628), cameraMode='orbit', settleFrames=60,
                          obs=dict(autoExposure=False, exposureScale=0.2, motionBlurStrength=0),
                          camera=dict(inclDeg=angle, azDeg=-22, paDeg=0, zoom=4, persp=0,
                                      panGal=[0, 0, 0], autoPersp=True),
                          linearWidth=1920, linearHeight=1080, geometryPolicy='literal',
                          echoState=True, pngOutPath=str(out / (name + '.png'))))
    with golden.gpu_lock(golden.GPU_LOCK_PATH, owner='dust metrics', stale_sec=float('inf'), backoff_max_sec=3):
        for group, w, h in [(jobs, cfg.resolution, cfg.resolution), (close, 1920, 1080)]:
            for j in group:
                j['id'] = j['id'].split(':')[0]
                j.update(linearStage='tauV', linearOutPath=str(out / (j['id'] + '.f32')))
            spec = out / f'spec{w}.json'
            spec.write_text(json.dumps(dict(stateMode='independent', viewportWidth=w,
                                            viewportHeight=h, jobs=group), indent=2))
            subprocess.run(['node', golden.BATCH_RENDERER, '--web-root', ROOT, spec,
                            out / f'report{w}.json'], cwd=JEPA, check=True)


def plot(out):
    data = json.loads((out / 'metrics.json').read_text())
    results = data['renders']
    cats = data['catalogues']
    image = Image.new('RGB', (1032, 540), '#101723')
    draw = ImageDraw.Draw(image)
    draw.text((20, 12), 'OPTICAL DEPTH       Orange   GPU       Blue   catalogue', fill='white', font_size=16)

    def panel(i, title, series, axis):
        x, y = 28 + 342 * (i % 3), 82 + 242 * (i // 3)
        draw.text((x, y - 26), title, fill='white', font_size=15)
        top = max(max(values) for values in series) or 1
        for j in range(5):
            draw.line((x, y + j * 39, x + 295, y + j * 39), fill='#344259')
        for values, colour in zip(series, ['#ffb152', '#70c9ff']):
            draw.line([(x + 295 * k / (len(values) - 1), y + 156 * (1 - v / top))
                       for k, v in enumerate(values)], fill=colour, width=2)
        draw.text((x, y + 164), f'{axis}    |    max {top:.3g}', fill='#b3c0d3', font_size=13)

    face = results['spiral_faceon']
    panel(0, 'Face-on   /   mean tau V', [face['tauByQuarterRd'],
          cats[face['catalogue']]['face']['tauByQuarterRd'][:12]], 'R   0 to 3 Rd')
    panel(1, 'S5   /   mean A_V (mag)', [results['s5_towards_centre']['avByDegree']], '|b|   0 to 30 deg')
    for i, name in enumerate(['spiral_edgeon', 'base_i84', 'base_i87', 'base_i88']):
        r = results[name]
        cat = cats[r['catalogue']]

        def vertical(e, scale):
            rows = e['rows']
            return [
                rows[round(len(rows)/2 - 0.5 + k*0.002*scale)] / sum(rows) * scale
                for k in range(-100, 101)]

        panel(i + 2, name + '   /   normalised column',
              [vertical(r, r['scale']), vertical(cat['edge'], cat['scale'])], 'z   -0.2 to 0.2 u')
    image.save(out / 'profiles.png')


if __name__ == '__main__':
    out = Path(sys.argv[1]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    if '--analyse' not in sys.argv:
        render(out, morphology='--morphology' in sys.argv)
    subprocess.run([ROOT / 'node_modules/.bin/vite-node', 'tools/dust/analyse.ts', out],
                   cwd=ROOT, check=True)
    plot(out)
