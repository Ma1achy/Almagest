import type { RendererSession } from '../../session/renderer-session';
import type { Universe } from '../../session/universe';
import { mat3ToQuat } from '../../core/camera';
import { DISTANCE_BANDS, FIELD_DEPTH_R, FIELD_PIXELS, FIELD_SIDE_DEG, FIELD_STACK, MARK_COLOURS,
  SKY_MAP_R, distanceColour, fieldReport, wholeSky } from '../../universe/field-survey';

function deepFieldData(u: Universe, map?: ReturnType<typeof wholeSky>) {
  const picture = u.listing();
  if (!picture) return;
  const { list, view } = u.catalogue();
  const allSky = map ?? wholeSky(list, view.eye, u.stage.key, SKY_MAP_R);
  const ready = !u.search.pending && !u.search.reached && !u.trouble && u.shownTo === FIELD_DEPTH_R &&
    u.search.completeTo >= FIELD_DEPTH_R && u.search.allSkyTo >= SKY_MAP_R && !picture.marks.some(m => m.magnitudeR < FIELD_DEPTH_R && m.form === 'even');
  return { ...fieldReport(picture), ready, seed: u.seed, host: u.stage.key, eye: u.eye(), etaMpc: u.now.eta,
    search: u.search, shownTo: u.shownTo, trouble: u.trouble, mapLimitR: SKY_MAP_R, allSky };
}

type Data = NonNullable<ReturnType<typeof deepFieldData>>;
type Mode = 'Positions' | 'Picture' | 'Both';

const painted = new WeakMap<HTMLCanvasElement, Data['allSky']>();
function paint(layer: HTMLCanvasElement, map: HTMLCanvasElement, data: Data, mode: Mode, distance: boolean) {
  const field = layer.getContext('2d')!, sky = map.getContext('2d')!;
  layer.width = data.widthPx;
  layer.height = data.heightPx;
  if (mode === 'Positions') {
    field.fillStyle = '#060914';
    field.fillRect(0, 0, layer.width, layer.height);
  }
  if (mode !== 'Picture') for (const m of data.marks) {
    const colour = distance ? distanceColour(m.distanceMpc) : MARK_COLOURS[m.form];
    field.beginPath();
    field.arc(m.xPx, m.yPx, mode === 'Both' ? 4 : 2, 0, Math.PI * 2);
    if (mode === 'Both') {
      field.strokeStyle = colour;
      field.lineWidth = 1.5;
      field.stroke();
    } else {
      field.fillStyle = colour;
      field.fill();
    }
  }
  if (painted.get(map) === data.allSky) return;
  painted.set(map, data.allSky);
  sky.clearRect(0, 0, map.width, map.height);
  for (const m of data.allSky) {
    sky.fillStyle = distanceColour(m.distanceMpc);
    sky.fillRect((1 + m.x) * map.width / 2, (1 + m.y) * map.height / 2, 2, 2);
  }
}

export function deepField(session: RendererSession, canvas: HTMLCanvasElement) {
  session.starSystem.close();
  session.applySurveyPreset('hst_acs_bvi');
  session.setObs({ ...FIELD_STACK, exposureProgram: 'M', autoExposure: false, filmDevice: 'telescope',
    drawn: undefined, enableDeepField: true, enableLensing: false, enableLensedSource: false, enableForegroundStars: false,
    cirrusStrength: 0, freezeDetectorNoise: true, redshiftZ: 0, presentMode: 1 });
  session.setCamera({ mode: 'fly', width: FIELD_PIXELS, height: FIELD_PIXELS, winding: 1,
    flyPos: [0,0,0], flyVel: [0,0,0], flyQuat: [0,0,0,1], goToFlight: null,
    fovYDeg: FIELD_SIDE_DEG, digitalZoom: 1, aim: undefined, place: undefined });
  const parent = canvas.parentElement!;
  const title = document.title, overflow = parent.style.overflow;
  parent.style.overflow = 'auto';
  document.title = 'Deep field';
  const root = document.createElement('main'), image = document.createElement('figure'), panel = document.createElement('section');
  root.style.cssText = 'display:flex;gap:20px;flex-wrap:wrap;padding:16px;color:#ecf0fa;font:14px/1.5 system-ui;background:#080c15';
  image.style.cssText = 'margin:0;position:relative;width:min(95vw,95vh,max(55vw,100vw - 445px));aspect-ratio:1;align-self:start';
  panel.style.cssText = 'max-width:365px;flex:1 1 330px';
  const layer = document.createElement('canvas'), map = document.createElement('canvas');
  layer.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  map.width = 1080;
  map.height = 540;
  map.style.width = '100%';
  map.setAttribute('aria-label', 'Whole sky by distance');
  parent.append(root);
  root.append(image, panel);
  image.append(canvas, layer);
  const add = <K extends keyof HTMLElementTagNameMap>(tag: K, label = '') => {
    const node = document.createElement(tag);
    node.textContent = label;
    panel.append(node);
    return node;
  };
  add('h2', 'Deep field');
  add('p', 'Hubble ACS · 11 arcmin² · 174.4 ks · r < 30.3 using the XDF F606W depth');
  let mode: Mode = 'Positions', distance = false, data: Data | undefined;
  const controls = add('div'), legend = add('p'), status = add('div', 'Opening the catalogue…');
  const table = add('table');
  table.style.cssText = 'width:100%;text-align:right;font-variant-numeric:tabular-nums';
  add('p', 'Galaxies per square degree. SDSS r to 17.77 and WHT r from 21 to 23. The faint comparison uses the HDF-S F606W fit. A dash means no comparison.');
  const caption = add('strong');
  panel.append(map);
  add('div', 'Hammer map · distance from the same eye · centre on the field');
  const scale = add('div');
  for (const band of DISTANCE_BANDS) {
    const mark = document.createElement('span');
    mark.textContent = '● ' + band.label + '  ';
    mark.style.color = band.colour;
    scale.append(mark);
  }
  add('div', 'Strauss et al. (2002), Metcalfe et al. (2001), Illingworth et al. (2013)');
  const buttons = ['Positions', 'Picture', 'Both', 'Distance'].map(label => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'margin:0 4px 4px 0;border:0;border-radius:4px;padding:8px;color:#fff;cursor:pointer';
    b.onclick = () => { if (label === 'Distance') distance = !distance; else mode = label as Mode; redraw(); };
    controls.append(b);
    return b;
  });
  function redraw() {
    for (const b of buttons) {
      const active = b.textContent === 'Distance' ? distance : b.textContent === mode;
      b.style.background = active ? '#306999' : '#293146';
      b.setAttribute('aria-pressed', String(active));
    }
    const colours = distance ? DISTANCE_BANDS.map(b => [b.label, b.colour] as const) : Object.entries(MARK_COLOURS);
    legend.replaceChildren(...colours.map(([label, colour]) => {
      const mark = document.createElement('span');
      mark.textContent = '● ' + label + '  ';
      mark.style.color = colour;
      return mark;
    }));
    if (data) paint(layer, map, data, mode, distance);
  }
  redraw();
  let mapped: ReturnType<Universe['catalogue']> | undefined;
  let current: Universe | null = null, stamp = '', frame = 0;
  function update() {
    frame = requestAnimationFrame(update);
    const u = session.universe;
    if (!u) return;
    if (current !== u) {
      current = u;
      const axes = u.stage.axes;
      session.setCamera({ flyQuat: mat3ToQuat([0,1,2].flatMap(i => axes.map(row => row[i]!))) });
      u.surveyDepth = FIELD_DEPTH_R;
      stamp = '';
      return;
    }
    const key = [u.pictureKey, u.trouble, u.search.reached, u.search.pending, u.search.completeTo, u.search.allSkyTo].join('/');
    if (key === stamp) return;
    stamp = key;
    const next = u.catalogue();
    const sameMap = mapped?.list === next.list && mapped.view.eye.every((x,i) => x === next.view.eye[i]);
    data = deepFieldData(u, sameMap ? data?.allSky : undefined);
    mapped = next;
    if (!data) return;
    const { listed, drawn, even, search, forms, allSky } = data;
    const limit = search.reached === 'time' ? 'Time limit reached' : search.reached ? 'Storage limit reached' : '';
    const state = u.trouble || limit || (search.pending ? 'Searching' : data.ready ? 'Ready' : 'Drawing');
    status.textContent = `${listed} listed · ${drawn} drawn · ${even} only in even light. ${forms.point} points · ${forms.profile} profiles · ${forms.full} full. ${state} · ${search.listBytes} / ${search.bytes} bytes · ${Number.isFinite(search.ms) ? search.ms + ' ms' : 'no time limit'}`;
    table.replaceChildren();
    const row = (cells: string[]) => {
      const tr = table.insertRow();
      for (const cell of cells) tr.insertCell().textContent = cell;
    };
    row(['r', 'Count', 'Per deg²', 'Survey / fit', 'Ratio']);
    for (const b of data.bins) row([`${b.low ?? ''}–${b.high}`, String(b.count), Math.round(b.catalogueDeg2).toLocaleString(),
      b.observedDeg2 ? Math.round(b.observedDeg2).toLocaleString() : '—', b.ratio?.toFixed(2) ?? '—']);
    caption.textContent = `Whole sky · ${allSky.length} found at r < ${SKY_MAP_R}${search.allSkyTo < SKY_MAP_R ? ' · incomplete' : ''}`;
    redraw();
  }
  update();
  return { json: () => data, close() {
    cancelAnimationFrame(frame);
    if (current) current.surveyDepth = undefined;
    document.title = title;
    parent.style.overflow = overflow;
    parent.insertBefore(canvas, root);
    root.remove();
  } };
}
