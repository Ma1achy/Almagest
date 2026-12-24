"""Use the golden runner's scene definitions, independent pages and GPU lock."""
import json
import os
from copy import deepcopy
from math import log10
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


def render(out, morphology=False, ir=False, review=False):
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
    observer = json.loads(subprocess.check_output(
        [ROOT / 'node_modules/.bin/vite-node', 'tools/dust/observer.ts'], cwd=ROOT, text=True).splitlines()[-1])
    for job in jobs:
        if job['id'].split(':')[0] == 's5_towards_centre':
            # Keep the old fly frame in the off control for the byte check.
            if observer['enabled']:
                job['camera'].update(observer['camera'])
            else:
                alternate = deepcopy(job)
                alternate.update(id='s5_physical', pngOutPath=str(out / 's5_physical.png'))
                alternate['camera'].update(observer['camera'])
                jobs.append(alternate)
            break
    if ir:
        # The tau tap is single-channel. Both raster taps are needed
        # for a paired flux difference at exactly this exposure.
        for job in list(jobs):
            name = job['id'].split(':')[0]
            if name not in names or name == 'barred':
                continue
            for label in ('clear', 'dust'):
                pair = deepcopy(job)
                pair.pop('pngOutPath', None)
                pair.update(id=f'ir_{label}_{name}')
                if label == 'clear':
                    pair.setdefault('params', {})['dust'] = 0
                jobs.append(pair)
    if morphology:
        for preset, name, angle, zoom, pan in [
            ('edge_on', 'edge_gas', 90, 2, 1.65), ('edge_on', 'face_891', 0, .62, 0),
            ('dwarf_irr', 'dwarf_face', 0, .62, 0), ('dwarf_irr', 'dwarf_edge', 90, .62, 0),
            ('quenched_s0', 's0_face', 0, .62, 0), ('quenched_s0', 's0_edge', 90, .62, 0),
        ]:
            jobs.append(dict(id=name, preset=preset, surveyPreset='hst_true_halpha',
                             params=dict(seed=891) if preset == 'edge_on' else {},
                             cameraMode='orbit', settleFrames=60, geometryPolicy='literal', echoState=True,
                             obs=dict(autoExposure=False, exposureScale=.2, motionBlurStrength=0),
                             camera=dict(inclDeg=angle, azDeg=0, paDeg=0, zoom=zoom, persp=0,
                                         panGal=[pan, 0, 0], autoPersp=True),
                             linearWidth=cfg.resolution, linearHeight=cfg.resolution,
                             pngOutPath=str(out / (name + '.png'))))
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
    if review:
        # Keep the physical solar viewpoint in both S0 cells. The unchanged
        # camera is covered separately by the full 26-scene optics comparison.
        if not observer['enabled']:
            jobs = [j for j in jobs if not j['id'].startswith('s5_towards_centre')]
            next(j for j in jobs if j['id'] == 's5_physical')['id'] = 's5_towards_centre'
        keep = {'spiral_faceon', 'spiral_edgeon', 's5_towards_centre', 'face_891', 'bar_plan'}
        jobs = [j for j in jobs if j['id'].split(':')[0] in keep]
    with golden.gpu_lock(golden.GPU_LOCK_PATH, owner='dust metrics', stale_sec=float('inf'), backoff_max_sec=3):
        for group, w, h in [(jobs, cfg.resolution, cfg.resolution), (close, 1920, 1080)]:
            for j in group:
                j['id'] = j['id'].split(':')[0]
                j.update(linearStage='raster' if j['id'].startswith('ir_') else 'tauV', linearOutPath=str(out / (j['id'] + '.f32')))
            spec = out / f'spec{w}.json'
            spec.write_text(json.dumps(dict(stateMode='independent', viewportWidth=w,
                                            viewportHeight=h, jobs=group), indent=2))
            subprocess.run(['node', golden.BATCH_RENDERER, '--web-root', ROOT, spec,
                            out / f'report{w}.json'], cwd=JEPA, check=True, env={**os.environ, 'VITE_ALMAGEST_CAPTURE': '1'})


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



def gas_panel(out):
    cats = json.loads((out / 'metrics.json').read_text())['catalogues']
    if not cats['628'].get('gas'):
        return
    image = Image.new('RGB', (1512, 1056), '#101723')
    draw = ImageDraw.Draw(image)
    colours = ['#60c7fa', '#f7ae57', '#ee85a5', '#92dc9a', '#f1f5ff']
    draw.text((25, 12), 'G2   /   blue 628      orange 891      pink 1300      green comparison', font_size=19)
    panels = [[] for _ in range(6)]
    for i, key in enumerate(['628', '891', '1300']):
        g = cats[key]['gas']
        a = g['profile']
        for j, field in enumerate(['hi', 'h2', 'dg']):
            panels[[0, 1, 4][j]].append(([(row['r']/g['r25'], row[field]) for row in a], i))
        panels[2].append((g['rmolFit']['points'], i))
        for field, style in [('hiPc', i), ('h2Pc', i+5)]:
            panels[3].append(([(row['r'], row[field]) for row in a if row['r'] <= 25], style))
        panels[5].append((g['mfArm']['points'], i))
        panels[5].append((g['mfIa']['points'], i+5))
        tau = cats[key]['face']['tauByQuarterRd']
        panels[4].append(([(g['rd']*(j+.5)/4/g['r25'], v/500) for j,v in enumerate(tau) if v is not None], i+5))
    panels[2].append(([(x, .8*(x-4.23)) for x in [1, 7]], 3))
    panels[3].append(([(r, 150*__import__('math').exp((r-8.5)/9.8)) for r in range(5,26)], 3))
    titles = [('Atomic gas  /  Msun per pc^2', 'R / R25'), ('Molecular gas  /  Msun per pc^2', 'R / R25'),
              ('log Rmol  /  Leroy line', 'log P/k'), ('HWHM pc   HI thick   H2 thin   KK09 green', 'R kpc'),
              ('D/G thick   tau V / 500 thin   central band', 'R / R25'),
              ('log dN/dM   arm thick   interarm thin', 'log cloud mass')]
    for i, series in enumerate(panels):
        x, y = 78 + 500*(i%3), 116 + 490*(i//3)
        title, axis = titles[i]
        points = [v for values, _ in series for v in values]
        xx, yy = zip(*points)
        xmin, xmax = min(xx), max(xx)
        ymin, ymax = min(0, min(yy)), max(yy)
        def px(a, b):
            return x+380*(a-xmin)/(xmax-xmin), y+345*(ymax-b)/(ymax-ymin)
        draw.text((x-35,y-53), title, font_size=17)
        draw.text((x+120,y+383), axis, font_size=17)
        if i == 4:
            draw.rectangle([px(0,1.5/500), px(.12,.5/500)], '#406343')
        for j in range(5):
            v, u = ymin+(ymax-ymin)*j/4, xmin+(xmax-xmin)*j/4
            draw.line([px(xmin,v), px(xmax,v)], '#344259')
            draw.text((x-65,px(0,v)[1]-8),f'{v:.2g}',font_size=14)
            draw.text((px(u,0)[0]-12,y+355),f'{u:.2g}',font_size=14)
        for values, style in series:
            if len(values)>1:
                draw.line([px(*v) for v in values], colours[style%5], width=3 if style<5 else 1)
    image.save(out / 'gas.png')


def sheets(root):
    anchor = golden.GOLDEN_DIR / 'e5b3a1ac8db1'
    dirs = [anchor, root/'offoff', root/'offon', root/'onon']
    labels = ['Anchor  e5b3a1a', 'G1b off   G2 off', 'G1b off   G2 on', 'G1b on   G2 on']
    groups = dict(six=['spiral_faceon','spiral_edgeon','s5_towards_centre','survey_hst','survey_jwst','s3_arm_segment'],
                  close=['base_i84','base_i87','base_i88'], s5=['s5_towards_centre'], arms=['gz2_spiral','spiral_faceon'],
                  bar=['barred','bar_plan','bar_core'], edge_gas=['edge_gas'],
                  types=['dwarf_face','dwarf_edge','s0_face','s0_edge'])
    for group, names in groups.items():
        w, h = (1920,1080) if group=='close' else (512,512)
        image = Image.new('RGB', (4*w, len(names)*(h+38)+(490 if group=='s5' else 0)), '#101723')
        draw = ImageDraw.Draw(image)
        for j, directory in enumerate(dirs):
            for i, name in enumerate(names):
                x,y = j*w, i*(h+38)
                path = directory/name/'display.png'
                if not path.exists():
                    path = directory/(name+'.png')
                if j==1 and name=='s5_towards_centre':
                    path = directory/'s5_physical.png'
                label = labels[j]+'    /    '+name
                if name=='s5_towards_centre' and j==0:
                    label += '    legacy eye'
                draw.text((x+10,y+8), label, font_size=17)
                if path.exists():
                    with Image.open(path) as im:
                        image.paste(im.convert('RGB'), (x,y+38))
                elif j==0:
                    draw.text((x+50,y+h//2),'No registered anchor',font_size=19,fill='#809abb')
                else:
                    raise FileNotFoundError(path)
            if group=='s5' and j:
                name = 's5_physical' if j==1 else 's5_towards_centre'
                r = json.loads((directory/'metrics.json').read_text())['renders'][name]
                for k,(values,title) in enumerate([(r['avByDegree'],'Mean A_V   |b|   0 to 30 deg'),
                    (r['avWindow']['byLongitude'],'Mean A_V   |b| = 4 deg   l = -10 to +10 deg')]):
                    top = 570+k*225
                    draw.text((x+16,top),title,font_size=16)
                    def coord(i,v):
                        return x+50+420*i/(len(values)-1), top+188-39*(log10(max(.01,v))+2)
                    for v in [.01,.1,1,10,100]:
                        draw.line([coord(0,v),coord(len(values)-1,v)],'#344259')
                        draw.text((x+10,coord(0,v)[1]-7),str(v),font_size=13)
                    draw.line([coord(i,v) for i,v in enumerate(values)],'#ffb152',width=3)
        image.save(root/(group+'.png'))
    pair = Image.new('RGB',(1512,2176),'#101723')
    for i, directory in enumerate(dirs[2:]):
        ImageDraw.Draw(pair).text((20,1088*i+4),labels[i+2],font_size=19)
        pair.paste(Image.open(directory/'gas.png'), (0,1088*i+32))
    pair.save(root/'gas.png')


if __name__ == '__main__':
    out = Path(sys.argv[1]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    if '--sheets' in sys.argv:
        sheets(out)
    else:
        if '--analyse' not in sys.argv:
            review = '--review' in sys.argv
            render(out, morphology=review or '--morphology' in sys.argv,
                   ir='--ir' in sys.argv, review=review)
        subprocess.run([ROOT / 'node_modules/.bin/vite-node', 'tools/dust/analyse.ts', out],
                       cwd=ROOT, check=True)
        plot(out)
        gas_panel(out)
