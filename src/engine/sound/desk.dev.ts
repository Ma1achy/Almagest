import { heard } from '../../core/workers/spawn';
import { SOUND_RECORDS } from '../../makers/shared/sound/records/catalogue';
import { NONE } from '../../universe/common';
import { seconds, type Moment } from '../../universe/time/clock';
import type { Jobs } from '../run/jobs/queue';
import type { PageHears } from './page';
import { inStudio } from './studio.dev';

export function soundDesk(page: PageHears, jobs: Jobs, seed: number, now: () => Moment): () => void {
  const desk = document.createElement('section');
  desk.ariaLabel = 'Sound studio';
  desk.style.cssText = 'position:fixed;inset:1rem 1rem auto auto;z-index:10000;max-height:90vh;overflow:auto;width:min(25rem,90vw);padding:16px;box-sizing:border-box;background:#101921;color:#f1f4f6;border:1px solid #768994;border-radius:8px;font:14px/1.5 system-ui;pointer-events:auto';
  const title = document.createElement('strong');
  title.textContent = 'Sound studio';
  const close = document.createElement('button');
  close.textContent = 'Close';
  close.style.float = 'right';
  const form = document.createElement('form'), select = document.createElement('select');
  form.style.cssText = 'display:grid;gap:8px;margin:14px 0';
  select.ariaLabel = 'Sound';
  select.add(new Option('Seeded place', ''));
  for (const record of SOUND_RECORDS.values()) select.add(new Option(record.id, record.id));
  const source = document.createElement('div'), controls = document.createElement('div');
  const input = (parent: HTMLElement, name: string, value: string, numeric = false) => {
    const label = document.createElement('label'), field = document.createElement('input');
    label.style.cssText = 'display:grid;grid-template-columns:1fr 1.4fr;gap:6px;margin:4px 0';
    field.style.minWidth = '0';
    if (numeric) { field.type = 'number'; field.step = 'any'; }
    field.value = value;
    label.append(name, field);
    parent.append(label);
    return field;
  };
  form.append(select, source);
  const worldSeed = input(form, 'Seed', String(seed), true);
  const length = input(form, 'Seconds', '5', true);
  length.min = '0.01';
  length.max = '40';
  const date = input(form, 'Epoch seconds', String(seconds(now())), true);
  const info = document.createElement('div'), audio = document.createElement('audio'), save = document.createElement('a');
  audio.controls = true;
  audio.style.width = '100%';
  save.style.color = '#9bd9ff';
  save.textContent = 'Save WAV';
  const result = document.createElement('pre');
  result.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 monospace';
  const render = document.createElement('button');
  render.textContent = 'Make sound';
  form.append(controls, render);
  desk.append(close, title, form, info, audio, save, result);
  let url: string | undefined;
  const clear = () => {
    audio.pause();
    audio.removeAttribute('src');
    save.hidden = audio.hidden = true;
    save.removeAttribute('href');
    if (url) URL.revokeObjectURL(url);
    url = undefined;
    result.textContent = info.textContent = '';
  };
  const release = () => { clear(); desk.remove(); };
  close.onclick = release;
  const choose = () => {
    clear();
    source.replaceChildren();
    controls.replaceChildren();
    const record = SOUND_RECORDS.get(select.value), ear = page.ear();
    date.value = record ? '' : String(seconds(now()));
    date.placeholder = 'Preview';
    const address = record ? undefined : input(source, 'World address', ear?.address ?? '');
    const coords = record ? [] : [input(source, 'Latitude °', '', true), input(source, 'Longitude °', '', true), input(source, 'Speed m/s', '0', true)];
    const edits = new Map<string, HTMLInputElement>();
    for (const [name, range] of Object.entries(record?.causes ?? {})) {
      const field = input(controls, name + ' ' + range.unit, range.optional ? '' : String(range.value), true);
      field.min = String(range.min);
      field.max = String(range.max);
      edits.set(name, field);
    }
    const change = record ? undefined : input(controls, 'Causes', '');
    if (change) change.placeholder = 'name=value';
    const stuff = input(controls, 'Materials', Object.entries(record?.stuffs ?? {}).map(pair => pair.join('=')).join(','));
    stuff.placeholder = 'slot=name';
    info.textContent = record?.summary ?? 'Use a world address and coordinates.';
    const make = async () => {
      clear();
      render.disabled = select.disabled = true;
      info.textContent = 'Making sound…';
      const flags = { seconds: length.value, stuff: stuff.value, ...(date.value ? { at: date.value } : {}),
        change: change?.value ?? [...edits].filter(([, field]) => field.value).map(([name, field]) => name + '=' + field.value).join(',') };
      const args = ['studio', ...record ? [record.id] : coords.map(field => field.value)];
      const reply = await inStudio(jobs, { args, address: address?.value ?? null, flags, moment: String(now()), universe: { seed: Number(worldSeed.value), how: NONE } });
      render.disabled = select.disabled = false;
      if (!desk.isConnected) return;
      if (!reply.ok) {
        info.textContent = reply.error.kind === 'usage' ? reply.error.say : JSON.stringify(reply.error);
        return;
      }
      const { wavBytes, ...report } = reply.value;
      result.textContent = JSON.stringify(report, (_, value) => typeof value === 'bigint' ? String(value) : value, 2);
      info.textContent = wavBytes ? 'Ready' : 'No sound here';
      if (!wavBytes) return;
      url = URL.createObjectURL(new Blob([wavBytes], { type: 'audio/wav' }));
      audio.src = save.href = url;
      save.download = (record?.id ?? 'place') + '.wav';
      save.hidden = audio.hidden = false;
    };
    form.onsubmit = event => { event.preventDefault(); heard(make(), 'Making a studio sound'); };
  };
  select.onchange = choose;
  choose();
  document.body.append(desk);
  return release;
}
