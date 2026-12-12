"""Run from photoreal with Python 3 + PyYAML and the filmstocks directory."""
import csv
import json
import math
import sys
from pathlib import Path

import yaml

root = Path(sys.argv[1])
curves = root / 'curves'
fallback = {'tmax_p3200': 1000, 'hie': 200, 'rollei_infrared_400': 400,
            'ektachrome_eir': 200, 'aerochrome_1443': 40, 'velvia_50': 50, 'kodachrome_64': 64}
labels = {'hie': 'Kodak HIE + No. 25', 'acros_100_ii': 'Fujifilm Acros II', 'ilford_hp5_plus': 'Ilford HP5 Plus',
          'phoenix_200': 'Harman Phoenix 200', 'gold_200': 'Kodak Gold 200',
          'ultramax_400': 'Kodak UltraMax 400', 'rollei_infrared_400': 'Rollei IR 400 + R72',
          'aerochrome_1443': 'Aerochrome 1443 + No. 12', 'ektachrome_eir': 'Ektachrome EIR + No. 12',
          'ektachrome_e100': 'Ektachrome E100', 'provia_100f': 'Provia 100F'}


def table(name):
    lines = (curves / (name+'.csv')).read_text().splitlines()
    it = csv.reader(row for row in lines if not row.startswith('#'))
    return next(it), list(it), lines[0]+' '+lines[2]


def crossing(rows, target, default):
    for (x, y), (u, v) in zip(rows, rows[1:]):
        if min(y, v) <= target <= max(y, v) and y != v:
            return x+(u-x)*(target-y)/(v-y)
    return default


def part(key, doc):
    params = doc.get('params', {})
    impl = doc.get('impl', 'photochemical_reversal')
    mono = impl == 'photochemical_bw'
    reflection = impl == 'instant_diffusion_transfer'
    iso = (params.get('iso_speed', {}).get('value') or
           params.get('exposure_index', {}).get('value') or fallback.get(key))
    if isinstance(iso, list):
        iso = fallback[key]
    proxy = {'rollei_infrared_400': 'ilford_hp5_plus', 'phoenix_ii_200': 'phoenix_200'}.get(key, key)
    prefix = 'film_'+key
    header, data, source = table('film_'+proxy+('_reflection' if reflection else '')+'_hd')
    columns = [2 if len(header) > 2 and key != 'hie' else 1] if mono else [1, 2, 3]
    hd = [[float(row[i]) for i in [0]+columns] for row in data if all(row[i] for i in columns)]
    if 'lux' not in header[0]:
        # Relative chart or radiant-only HIE. Estimate a pictorial speed anchor.
        toe = crossing([(r[0], r[1]) for r in hd], hd[0][1]+(.1 if mono else .15), None)
        for row in hd:
            row[0] = round(row[0]-toe+math.log10((.8 if mono else math.sqrt(2))/iso), 6)
    source += ' '+header[columns[0]]
    header, data, provenance = table(prefix+'_logsens')
    order = [1] if mono else ([3, 2, 1] if 'blue' in header[1] else [1, 2, 3])
    sensitivity = []
    for c in order:
        # Treat unspecified ordinates as relative linear response.
        sensitivity.append([[float(r[0]), float(r[c]) if 'logS' in header[c]
                             else round(math.log10(max(.0001, float(r[c]))), 6)] for r in data if r[c]])
    filt = {'hie': 'wratten_25', 'rollei_infrared_400': 'hoya_r72', 'aerochrome_1443': 'wratten_12',
            'ektachrome_eir': 'wratten_12'}.get(key)
    transmission = []
    if filt:
        _, rows, origin = table(filt+'_transmission')
        transmission = [[float(r[0]), float(r[-1] or 0)] for r in rows]
        provenance += ' '+origin
    mtf = [50]*3
    if (curves/(prefix+'_mtf.csv')).exists():
        h, data, _ = table(prefix+'_mtf')
        mtf = [round(crossing([(float(r[0]), float(r[c])) for r in data if r[c]], 50, 50), 2)
               for c in ([1, 2, 3] if len(h) == 4 else [1]*3)]
    rms = params.get('granularity_rms_x1000', {}).get('value') or (22 if iso >= 800 else 12)
    halo = [.0006]*3 if mono else [.0015, .0004, .0001]
    if key.startswith('phoenix'):
        halo = [.07, .01, .002]
    if key == 'hie':
        halo = [.15]*3
    rec = params.get('reciprocity', {})
    times = {}
    for row in table('reciprocity')[1]:
        if row[0] == key and row[1] and row[3] and float(row[1]) >= .01:
            t = float(row[1])
            times[t] = [round(t*float(row[3]), 6), t]
    if key == 'acros_100_ii':
        times[119] = [119, 119]
    grain = []
    if key == 'vision3_500t_remjet':
        _, rows, _ = table(prefix+'_rms_granularity')
        grain = [[[float(r[c]), float(r[c+3])] for r in rows] for c in (1, 2, 3)]
    label = labels.get(key, key.replace('_', ' ').title())
    return dict(id=key, label=label, version=1, kind='medium', impl=impl,
                **{'in': 'PhotonExposure', 'out': 'Density'}, source=source+' '+provenance,
                params=dict(iso=iso, kelvin=3200 if 't_remjet' in key else 5500,
                            rms=[rms]*3, mtf50=mtf, halo=halo, criticalS=1, p=rec.get('p', .77)),
                hd=hd, grain=grain, logSensitivity=sensitivity, transmission=transmission,
                times=[times[t] for t in sorted(times)])


docs = {p.stem: yaml.safe_load(p.read_text()) for p in sorted((root/'parts/films').glob('*.yaml'))}
# The two existing reversal parts have new independent traces in this catalogue.
for name, rms in [('velvia_50', 9), ('kodachrome_64', 10)]:
    docs[name] = {'params': {'granularity_rms_x1000': {'value': rms}}}
stocks = {k: part(k, d) for k, d in docs.items() if (curves/('film_'+k+'_logsens.csv')).exists()}

# The BW curve is a print scan (Analog.Cafe, December 2021 lot), not
# calibrated reflection sensitometry. Decode sRGB and remove our cover
# transmission to avoid applying it twice. Centre the five-step wedge.
from copy import deepcopy
colour = json.loads(Path('data/parts/media.json').read_text())[-1]
bw = deepcopy(colour)
bw.update(id='sx70_bw', label='SX-70 B&W', logSensitivity=stocks['ilford_hp5_plus']['logSensitivity'],
          source='https://www.polaroid.com/en_us/products/bw-sx70-instant-film 160 ASA. '
          'https://s3.ca-central-1.amazonaws.com/analog.cafe/downloads/GUIDE-polaroid-film-characteristic-curves-2nd-edition-Analog.Cafe.pdf#page=3 '
          'Pre-2024 scan proxy, sRGB assumed. HP5 spectral, modern SX transport and noise proxies.')
bw['hd'] = []
with (root/'instant/curves/film_polaroid_sx70_bw_scan_tone.csv').open() as f:
    for row in csv.DictReader(f):
        linear = ((float(row['scan_gray_code_value'])/255+.055)/1.055)**2.4
        x = math.log10(.65*12.5/160)+(2+float(row['relative_exposure_stops']))*math.log10(2)
        bw['hd'].append([x, -math.log10(min(1, (linear-.004)/.85))])
tz = deepcopy(colour)
tz.update(id='time_zero', label='Time-Zero Supercolor', source=
          'https://125px.com/docs/film/polaroid/timezfds.pdf 150 ISO, 5 min. '
          'https://www.wkbpic.com/wkbx/SA/1980/1980-12-01.pdf#page=128 10/30/60 s. '
          'Modern SX spectral and reflection proxy, transfer rates inferred. No measured dye spectra.')
tz['params']['iso'] = 150
for row in tz['hd']:
    row[0] += math.log10(160/150)
stocks.update(sx70_bw=bw, time_zero=tz)

Path('data/parts/catalogue.json').write_text('{\n'+',\n'.join(
    '  '+json.dumps(k)+': '+json.dumps(v, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
    for k, v in stocks.items())+'\n}\n')
