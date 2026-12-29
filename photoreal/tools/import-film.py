"""Run from photoreal with Python 3 + PyYAML and the filmstocks directory."""
from copy import deepcopy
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


def wedge(rows):
    # Unknown wedge constant. Assume 3 decades full height (Phoenix
    # chart span), then remove Planck spectral radiance per nm.
    peak = max(y for _,y in rows)
    result = []
    for nm,y in rows:
        lamp = (555/nm)**5*math.expm1(14387769/(555*2856))/math.expm1(14387769/(nm*2856))
        result.append([nm,3*y/peak-math.log10(lamp)])
    top = max(y for _,y in result)
    return [[nm,round(y-top,6)] for nm,y in result]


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
    phoenix = key in ('phoenix_200','phoenix_ii_200')
    if phoenix:
        # The sheet supplies no lux-second reference. Place centre of
        # chart at a metered midtone halfway between EI100 and 200 in
        # stops, independent of the cassette ISO. 35mmc AW box-speed
        # scans show thin shadows and clipped lights.
        second = key=='phoenix_ii_200'
        source += (' Estimated log H=1.5 at 8.125/sqrt(100*200) lux s. '
                   'https://www.35mmc.com/01/12/2023/harman-phoenix-200-first-roll-experiences/')
        for row in hd:
            row[0] = (row[0]-1.5)*(1.25 if second else 1)+math.log10(8.125/math.sqrt(20000))
        if second:
            source += ' Speculative II: I curve broadened 25% (one extra stop over central 1.2 log H).'
    elif 'lux' not in header[0]:
        # Relative chart or radiant-only HIE. Estimate a pictorial speed anchor.
        toe = crossing([(r[0], r[1]) for r in hd], hd[0][1]+(.1 if mono else .15), None)
        for row in hd:
            row[0] = round(row[0]-toe+math.log10((.8 if mono else math.sqrt(2))/iso), 6)
    source += ' '+header[columns[0]]
    header, data, provenance = table(prefix+'_logsens')
    order = [1] if mono else ([3, 2, 1] if 'blue' in header[1] else [1, 2, 3])
    sensitivity = []
    for c in order:
        if phoenix or key.startswith('ilford_'):
            sensitivity.append(wedge([(float(r[0]),float(r[c])) for r in data if r[c]]))
            continue
        sensitivity.append([[float(r[0]), float(r[c]) if 'logS' in header[c]
                             else round(math.log10(max(.0001, float(r[c]))), 6)] for r in data if r[c]])
    if phoenix or key.startswith('ilford_'):
        provenance += ' Estimated 3 log units full wedge, 2856 K removed.'
    filt = {'hie': 'wratten_25', 'rollei_infrared_400': 'hoya_r72', 'aerochrome_1443': 'wratten_12',
            'ektachrome_eir': 'wratten_12'}.get(key)
    transmission = []
    if filt:
        _, rows, origin = table(filt+'_transmission')
        transmission = [[float(r[0]), float(r[-1] or 0)] for r in rows]
        if filt=='wratten_12':
            transmission = [[float(r[0]),float(r[-1])] for r in rows if r[-1]]
            provenance += ' Hold last measured W12 transmission through IR tail.'
        provenance += ' '+origin
    estimates = []
    pgi = dict(ektar_100=25, portra_160=28, portra_400=37, gold_200=44, ultramax_400=46, portra_800=48)
    rms = params.get('granularity_rms_x1000', {}).get('value')
    if key in ('superia_xtra_400','pro_400h','fujicolor_c200'):
        # Equal independent layer variance, linearised visual density.
        estimates.append(f'Fuji visual RMS {rms} at 48 um divided by norm of Rec.709 weights to estimate layer RMS')
        rms /= math.hypot(.2126,.7152,.0722)
    elif key in pgi or key == 'fujifilm_200':
        index = pgi.get(key, 44)
        estimates.append(f'Kodak PGI {index} (Ektar upper bound, Fujifilm 200 Gold proxy), '
                         'assume 10% RMS per 4-unit JND, UltraMax at Fuji consumer layer RMS')
        rms = 4/math.hypot(.2126,.7152,.0722)*1.1**((index-46)/4)
    elif not rms and not phoenix:
        if key=='ilford_delta_3200':
            rms = 18
            estimates.append('T-Max P3200 equivalent speed proxy')
        elif mono and key != 'ilford_xp2_super':
            rms = (10 if 'delta' in key else 17)*(iso/400)**.25
            estimates.append('quarter-power speed law from T-Max 400 RMS 10 for Delta or Tri-X RMS 17 for conventional silver')
        else:
            rms = 7*(iso/500)**.25
            estimates.append('5219 green net D=1 ~7 scaled by fourth root of speed ratio')
    elif not phoenix:
        estimates.append('reported RMS retained, assume 48 um where unspecified')
    if phoenix:
        rms = 17 if not second else math.sqrt(17*10)
        estimates.append('strong visible grain bracketed by Tri-X 17 and T-Max 400 10, I upper end and II geometric midpoint')
    if (curves/(prefix+'_mtf.csv')).exists():
        h, data, origin = table(prefix+'_mtf')
        source += ' '+origin
        mtf = []
        for c in ([1,2,3] if len(h)==4 else [1]*3):
            trace = [(float(r[0]), float(r[c])) for r in data if r[c]]
            value = crossing(trace,50,None)
            if value is None:
                (x,y),(u,v) = trace[-2:]
                value = u+(50-v)*(u-x)/(v-y) if v < y else u
                estimates.append(f'MTF channel {c} terminal tangent or chart lower bound')
            mtf.append(round(value,2))
    else:
        # Constant grain-area product as a first-order blur estimate.
        mtf = [round((52*17 if mono and key!='ilford_xp2_super' else 60*4)/rms,2)]*3
        estimates.append('MTF50 inverse RMS, anchored to Tri-X 52 or Portra 400 green 60')
    # Normal-incidence base reflection, attenuated on both traversals.
    # Assume a clearing backing OD 1, grey base OD .5 or remjet OD 2.
    od = (0 if key=='hie' else .5 if key.startswith('fomapan') or key=='ilford_sfx_200'
          else 2 if 'remjet' in key else 1)
    if phoenix:
        od = 0 if second else .05
        estimates.append('limited base protection I assumed 0.05 OD, II no traditional AH')
    halo = [round(.03*10**(-2*od)*v,10) for v in ([1]*3 if mono else [1,.00332/.03,.000158/.03])]
    estimates.append(f'CineStill unbacked return proxy attenuated twice through assumed OD {od}')
    rec = params.get('reciprocity', {})
    times = {}
    limits = {}
    colour = []
    fits = {r[0]:float(r[1]) for r in table('reciprocity_fits')[1]}

    for row in table('reciprocity')[1]:
        if row[0] != key or not row[1]:
            continue
        t = float(row[1])
        if row[2]=='not_recommended':
            limits.setdefault('nr',t)
        if row[2]=='filter_only':
            row[3] = '1'
        if row[3] and t >= .01:
            if row[6] or row[2]=='no_exposure_compensation':
                colour.append([t,row[6]])

            t = float(row[1])
            times[t] = [round(t*float(row[3]), 6), t]
    if key == 'acros_100_ii':
        times[119] = [119, 119]
    exponent = rec.get('p') or fits.get(key)
    if not exponent:
        exponent = 1
        estimates.append('hold last measured exposure correction factor beyond data, no further loss assumed')
    source += ' Estimates: '+'. '.join(estimates)+'.'
    grain = []
    if key == 'vision3_500t_remjet':
        _, rows, _ = table(prefix+'_rms_granularity')
        grain = [[[float(r[c]), float(r[c+3])] for r in rows] for c in (1, 2, 3)]
    label = labels.get(key, key.replace('_', ' ').title())
    if key=='phoenix_ii_200':
        label = 'Harman Phoenix II 200 · speculative H&D'
    return dict(id=key, label=label, version=1, kind='medium', impl=impl,
                **{'in': 'PhotonExposure', 'out': 'Density'}, source=source+' '+provenance,
                params=dict(iso=iso, kelvin=3200 if 't_remjet' in key else 5500,
                            rms=[rms]*3, mtf50=mtf, halo=halo, criticalS=1, p=exponent),
                hdIlluminant='daylight+W12' if filt=='wratten_12' else 'reference',
                hd=hd, grain=grain, logSensitivity=sensitivity, transmission=transmission,
                times=[times[t] for t in sorted(times)], **limits,
                cc=colour if any(r[1] for r in colour) else [])


docs = {p.stem: yaml.safe_load(p.read_text()) for p in sorted((root/'parts/films').glob('*.yaml'))}
# The two existing reversal parts have new independent traces in this catalogue.
for name, rms in [('velvia_50', 9), ('kodachrome_64', 10)]:
    docs[name] = {'params': {'granularity_rms_x1000': {'value': rms}}}
stocks = {k: part(k, d) for k, d in docs.items() if (curves/('film_'+k+'_logsens.csv')).exists()}

media = json.loads(Path('data/parts/media.json').read_text())
for medium in media:
    name = {'portra':'portra_400','ektar':'ektar_100'}.get(medium['id'])
    if name:
        measured = part(name, dict(impl=medium['impl'],params=dict(iso_speed=dict(value=medium['params']['iso']))))
        medium.update({k:v for k,v in measured.items() if k not in ('id','label')})
    if medium['id']=='cinestill':
        medium['params']['p'] = 1
        medium['source'] += '' if 'No further loss' in medium['source'] else ' No further loss assumed beyond 1 s. Estimated return 0.03 from unbacked acetate Fresnel reflection less absorption.'


# The BW curve is a print scan (Analog.Cafe, December 2021 lot), not
# calibrated reflection sensitometry. Decode sRGB and remove our cover
# transmission to avoid applying it twice. Centre the five-step wedge.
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
          'Instax Mini p3 spectral and sensitometric proxy. Stretch log H by 1.5 around D=.75 for medium contrast. '
          'Estimated half the Instax magenta blue absorption (INSTANT.md TZ-LAYERS), SX transport and noise.')
tz['params']['iso'] = 150
integral = stocks['instax_mini']
tz['source'] += ' '+integral['source']
tz['logSensitivity'] = integral['logSensitivity']
middle = crossing([(row[0],row[2]) for row in integral['hd']],.75,None)
tz['hd'] = [[math.log10(8.125/150)+1.5*(x-middle),*dens] for x,*dens in integral['hd']]
stocks.update(sx70_bw=bw, time_zero=tz)


curves = root/'weird/curves'


def special(key, label, prototype, speed, citation):
    medium = deepcopy(stocks[prototype])
    medium.update(id=key, label=label, source=citation+' Other quantities estimated from '+prototype+'.')
    for row in medium['hd']:
        row[0] += math.log10(medium['params']['iso']/speed)
    medium['params']['iso'] = speed
    medium['times'] = []
    medium['cc'] = []
    medium.pop('nr',None)
    stocks[key] = medium
    return medium


def points(filename, columns=(0, 1)):
    return [[float(row[c]) for c in columns] for row in table('film_'+filename)[1]
            if all(row[c] for c in columns)]


def relative(filename):
    return [[nm, math.log10(max(1e-5, v))] for nm, v in points(filename)]


def anchor(rows, index, density, log_h):
    offset = log_h-crossing([(r[0], r[index]) for r in rows], density, None)
    return [[r[0]+offset, *r[1:]] for r in rows]


ortho = special('ilford_ortho_plus', 'Ortho Plus · ID-11 8 min', 'ilford_hp5_plus', 80,
                table('film_ilford_ortho_plus_hd')[2]+' Estimated 3 log units full wedge, 2856 K removed.')
ortho['logSensitivity'] = [wedge(points('ilford_ortho_plus_logsens'))]
oh = points('ilford_ortho_plus_hd')
ortho['hd'] = anchor(oh, 1, oh[0][1]+.1, -2)
tp = special('tech_pan', 'Technical Pan 2415 · Technidol', 'tmax_100', 25,
             table('film_kodak_technical_pan_2415_hd_technidol_9min')[2]+' Kodak P-255 pp.3,9,11.')
tp['hd'] = points('kodak_technical_pan_2415_hd_technidol_9min')
tp['logSensitivity'] = [points('kodak_technical_pan_2415_logsens')]
tp['params'].update(rms=[5]*3,mtf50=[160]*3)
tp['source'] += ' MTF50 estimated at half 320 lp/mm resolution.'
ortho['params'].update(rms=[17*(80/400)**.25]*3,mtf50=[52*(400/80)**.25]*3)
ortho['source'] += ' Tri-X quarter-power speed estimate for RMS and reciprocal MTF.'
tp['times'] = [[1, 1], [15, 10]]

# A plate holder cropped to the same 36 x 24 mm gate. Preserve UKST
# relative curves. Tie their sky points to an assumed dark site rather
# than interpreting the paper's horizontal coordinates as lux seconds.
for key, label, band in [
        ('iiia_j', 'IIIa-J + GG385', 'iiia_j_gg385_passband'),
        ('iiia_f', 'IIIa-F + OG590', 'iiia_f_relative_spectral_p315'),
        ('tp4415', 'Hypered Tech Pan 4415 + OG590', 'technical_pan_4415_hypered_relative_spectral_p315'),
        ('poss_o', '103a-O · POSS I', '103a_o_poss1_passband'),
        ('poss_e', '103a-E · POSS I', '103a_e_poss1_passband')]:
    hyper = key == 'tp4415'
    hd_file = 'kodak_'+('technical_pan_4415_hypered' if hyper else 'iiia_f')+'_hd_ukst'
    hd = points(hd_file)
    minutes = 70 if hyper else 60
    # Approximate sky-line intersection in Fig. 2. Includes the filter in
    # the reference. Assumed T=.83 at f/2.48, neutral sky 21.8 mag/arcsec².
    sky = 108864*10**(-.4*21.8)*minutes*60*math.pi*.83/(4*2.48**2)
    hd = anchor(hd, 1, 1.4 if hyper else 1.6, math.log10(sky))
    ei = round(.8/10**crossing(hd, hd[0][1]+.1, None), 2)
    spec = 'kodak_'+band
    plate = special(key, label, 'tech_pan', ei, table('film_'+spec)[2]+' '+table('film_'+hd_file)[2]+
                    ' UKST sky anchor assumed, effective EI only. IIIa-F wedge proxy for J and POSS.'
                    ' Relative passband, ideal OG590 edge on F/4415. No extrapolated reciprocity correction. MTF50 estimated from half Tech Pan resolution or T-Max 400 proxy for plates.')
    curve = relative(spec)
    if key in ('iiia_f','tp4415'):
        curve = [r for r in curve if r[0] >= 590]
    plate.update(holder='plate', hd=hd, logSensitivity=[curve])
    plate['params'].update(p=1, mtf50=[160 if hyper else 100]*3)

red = special('harman_red', 'Harman Red 125', 'phoenix_200', 125,
              table('film_harman_red_125_hd')[2]+' Phoenix sensitivities, unbalanced Status-channel print.')
rh = points('harman_red_125_hd', (0, 1, 2, 3))
red['preserveCrossover'] = True
red['hd'] = anchor(rh, 1, rh[0][1]+.15, math.log10(math.sqrt(2)/125))
# Model reported blue crossover in the two outer records with native
# blue sensitivity as a proxy. Relative gain is unknown.
blue = red['logSensitivity'][2]
for c in (0, 1):
    layer = red['logSensitivity'][c]
    red['logSensitivity'][c] = [r for r in blue if r[0] < layer[0][0]] + layer

# Select among all six permutations of the same EI-100 Gold proxy
# on rows A/B of the manufacturer's photographs. Row C stays held out.
for key, label, ei, source in [
        ('purple', 'LomoChrome Purple · EI 100', 100,
         'https://cdn.downloads.lomography.com/downloads/lomochrome-purple-film-guide.pdf p.2. RBG inferred.'),
        ('metropolis', 'LomoChrome Metropolis · EI 100 proxy', 100,
         'https://cdn.downloads.lomography.com/downloads/lomochrome-metropolis-film-guide.pdf p.2. '
         'RGB retained. Unknown actual EI. No isolated desaturation measurement.'),
        ('turquoise', 'LomoChrome Turquoise · EI 100', 100,
         'https://cdn.downloads.lomography.com/downloads/turquoise-film-guide.pdf p.2. Chart inferred routing.'),
        ('switch_azure', 'Harman Switch Azure', 125,
         'https://www.harmanphoto.co.uk/amfile/file/download/file/1969/product/2229/ Manufacturer routing.')]:
    prototype = 'phoenix_ii_200' if key=='switch_azure' else 'gold_200'
    variant = special(key, label, prototype, ei, source+' Visible-only layer hypothesis.')
    order = {'purple': (0, 2, 1), 'metropolis': (0, 1, 2)}.get(key, (2, 1, 0))
    variant['logSensitivity'] = [variant['logSensitivity'][i] for i in order]

# Filmstocks YAML thickness, 135 format when multiple gauges are given.
for item in [*media,*stocks.values()]:
    if item['impl']=='instant_diffusion_transfer':
        continue
    key = item['id']
    info = docs.get(key,{}).get('params',{}).get('base_thickness_mm',{})
    glass = item.get('holder')=='plate' and key!='tp4415'
    polyester = key in ('tp4415','tech_pan','portra_160','aerochrome_1443','rollei_infrared_400')
    mm = info.get('value')
    if isinstance(mm,list):
        mm = mm[0]
    support = 'glass' if glass else 'polyester' if polyester else 'acetate'
    item['base'] = dict(mm=mm or (1 if glass else dict(tp4415=.178,tech_pan=.1,hie=.12,
                         harman_red=.125,switch_azure=.125).get(key,.127)),
                        index=1.52 if glass else 1.65 if polyester else 1.48,
                        material=support,source=info.get('source') or
                        'Estimated gauge from CRITIQUE §1.7, WEIRD or nominal 5 mil 135. Index estimated.')
Path('data/parts/media.json').write_text(json.dumps(media,ensure_ascii=False,indent=2)+'\n')

Path('data/parts/catalogue.json').write_text('{\n'+',\n'.join(
    '  '+json.dumps(k)+': '+json.dumps(v, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
    for k, v in stocks.items())+'\n}\n')
