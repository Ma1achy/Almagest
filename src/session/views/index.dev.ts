import { drawsNothing } from '../../engine/render/gpu/processor';
import { heard, noteFault } from '../../core/workers/spawn';
import type { BareRenderer } from '../../engine/render/frame/render.gpu';
import { plugView, viewByName, type View } from '../../engine/render/views/debug/views.dev';
import { cellLevel, itemTable, keepSince, type ItemTable } from '../../engine/render/views/items.dev';
import { BINS_PER_TEN, limiting, type Census } from '../../engine/render/views/limits.dev';
import { viewingKey } from './words';
import type { LookValues } from '../../engine/render/views/values.dev';
import type { LookPlan, RowsLook } from '../../engine/render/views/rows.gpu';
import type { LookForm } from '../../engine/render/views/view-forms.dev';
import { selectedView, whenLeft } from '../../engine/render/views/view-choice.dev';
import type { Choice } from '../../engine/render/level/world';
import { viewNamed } from '../plug/register';
import { beatOf, panelOf, type Beat, type Panel } from './panels.dev';
import type { BareSession } from '../index';
import { cameraViewKey } from '../../engine/render/camera/flight/state';

export interface UnderPointer { what: string; value?: number; metres?: number; level?: string; address?: string; cellLevel?: number; errorPx?: number; radiusPx?: number; shownS?: number }
export interface LookReading {
  id: string; label: string; unit?: string; range?: readonly [number, number];
  least?: number; most?: number; median?: number; share?: number;
  names?: readonly string[]; colours?: readonly string[]; logarithmic?: boolean; stepped?: boolean;
  shown?: number; inside?: number;
  under?: UnderPointer; panel?: Panel; note?: string;
}
interface Shown { view: View; form?: LookForm; plan?: LookPlan; values?: LookValues; range?: readonly [number, number] }

const OF_SURFACES: ReadonlySet<LookForm['what']> = new Set(['shape', 'matter', 'seam', 'surface-level', 'ground']);
const BEATS = 600;
// source: OURS, numbers that change faster than this are not read
const PANEL_MS = 250, MEMORY_MS = 2000, AGES_MS = 900;
const filtered = (table: ItemTable, choices: readonly Choice[], form: LookForm): ItemTable => {
  for (const [i, { level }] of choices.entries()) if (form.only ? level !== form.only : form.item === 'level' && level !== 'ground') table.words[i * 8 + 5] = 0;
  if (form.item !== 'level' || form.only !== 'stars') return table;
  // source: flat-cells.ts cellColour, whose first colour is that of level -2
  const floats = new Float32Array(table.words.buffer);
  for (let i = 0; i < table.count; i++) floats[i * 8 + 4]! += 2;
  return table;
};

export class BareLook {
  pointer?: readonly [number, number];
  private shown: Shown[] = [];
  private key = '';
  private rows?: RowsLook;
  private host?: BareRenderer['host'];
  private making = false;
  private choosingField?: string;
  private answer?: BareRenderer['answer'];
  private choices: readonly Choice[] = [];
  private names: readonly string[] = [];
  private readonly since = new Map<string, number>();
  private readonly beats: Beat[] = [];
  census?: Census;
  private lastMs = 0; private lively = false; private measuredMs = 0; private toldMs = 0; private takenMs = 0; private told?: Panel;

  constructor(private readonly session: BareSession) {}

  get waiting() { return this.making || this.choosingField !== undefined; }

  private get panel() { return this.shown[0]?.view.onBare?.panel; }

  frame(nowMs: number) {
    const { session } = this, flat = session.flat;
    if (!flat) return;
    if (this.panel === 'lag' && this.lively && this.lastMs) {
      this.beats.push(beatOf(flat, nowMs - this.lastMs, nowMs / 1000));
      if (this.beats.length > BEATS) this.beats.shift();
    }
    this.lastMs = nowMs;
    this.lively = session.wantsFrame();
    this.choose(flat);
    if (this.panel) this.keepFresh(flat, nowMs);
    this.paintGround(flat);
    const plans = this.shown.flatMap(s => s.plan ? [s.plan] : []);
    if (!plans.length && !limiting(session.viewing)) return;
    if (!this.rows || this.host !== flat.host) { this.make(flat); return; }
    this.rows.pointer = this.pointer ?? [-1, -1];
    const ages = this.shown.some(s => s.form?.item === 'shown') && nowMs - this.takenMs > AGES_MS;
    if (flat.answer && (flat.answer !== this.answer || ages)) this.take(flat.answer, nowMs);
    if (ages) session.markDirty();
  }

  private plugView(id: string): View | undefined {
    const card = viewNamed(id);
    return card && plugView(card.system.id, card);
  }

  private choose(flat: BareRenderer) {
    const { session } = this, { viewing } = session, { split, beside } = viewing, id = selectedView(session);
    const key = id + viewingKey(viewing);
    if (key === this.key) return;
    this.key = key;
    const main = id === 'none' ? undefined : viewByName(id) ?? this.plugView(id), second = beside ? viewByName(beside) : undefined;
    const drawable = [main, second].filter((v): v is View => !!v && !v.onBare?.waits);
    const both = drawable.length > 1 && !!drawable[1]!.onBare?.look;
    this.shown = drawable.map((view, i) => this.showing(view, i ? split : 0, i ? 1 : both ? split : 1));
    flat.host.picture.showPart(main?.onBare?.part);
    this.paintedFor = '';
    session.debug.items = this.shown.some(s => s.form || s.view.onBare?.panel === 'waits') || undefined;
    this.answer = undefined;
    this.beats.length = 0;
    this.told = undefined;
    const { field } = main?.onBare ?? {};
    if (field) this.showField(field);
    const plans = this.shown.flatMap(s => s.plan ? [s.plan] : []);
    if (this.rows && this.host === flat.host) {
      flat.host.look = plans.length || limiting(viewing) ? this.rows : undefined;
      this.rows.limits = viewing;
      this.rows.show(plans);
    }
    session.markDirty();
  }

  private showing(view: View, from: number, to: number): Shown {
    const form = view.onBare?.look, shown: Shown = { view, form };
    if (!form) return shown;
    const { fromM, toM, strength, ends } = this.session.viewing, cut = form.what === 'distance' && fromM !== undefined;
    const linear = form.what === 'distance' && (ends ? ends === 'linear' : cut);
    shown.plan = { ...form, ...linear && { logarithmic: false }, ...cut && { range: [fromM, toM!] }, from, to, strength, heard: (values, range) => {
      shown.values = values;
      shown.range = range;
      this.session.markDirty();
    } };
    return shown;
  }

  private fadeFrom({ bins }: Census) {
    const { fromM } = this.session.viewing;
    if (fromM) return fromM;
    let left = bins.reduce((sum, n) => sum + n, 0) / 10;
    return 10 ** (Math.max(0, bins.findIndex(n => (left -= n) <= 0)) / BINS_PER_TEN);
  }

  private showField(field: string) {
    const { session } = this, { debug } = session;
    this.choosingField = field;
    heard(import('../../search/field/list.dev').then(({ chooseFields }) => {
      if (viewByName(selectedView(session))?.onBare?.field !== field) return;
      const result = chooseFields(field);
      if (!result.ok) { noteFault(result.error.message); return; }
      const choice = debug.fields = result.value;
      whenLeft(session, () => {
        if (debug.fields?.list !== choice?.list) return;
        debug.fields = undefined;
        this.key = '';
      });
      session.markDirty();
    }).finally(() => { if (this.choosingField === field) this.choosingField = undefined; }), 'The register of fields could not be loaded');
  }

  private make(flat: BareRenderer) {
    if (this.making) return;
    this.making = true;
    const { host } = flat, { session } = this, device = session.gpu.lease!.device;
    heard(import('../../engine/render/views/rows.gpu').then(({ RowsLook }) => RowsLook.create(device, navigator.gpu.getPreferredCanvasFormat(), host, () => session.markDirty())).then(result => {
      if (!result.ok) { noteFault(result.error.message); return; }
      const rows = result.value;
      this.rows?.destroy();
      this.rows = rows;
      this.host = host;
      this.key = '';
      rows.counted = census => {
        this.census = census;
        const fadeM = this.fadeFrom(census);
        if (fadeM !== rows.fadeM) { rows.fadeM = fadeM; if (session.viewing.fade) host.redraw(); }
        session.markDirty();
      };
      session.markDirty();
    }).finally(() => { this.making = false; }), 'The views of the picture');
  }

  private paintedFor = '';
  private painting = false;
  private paintGround(flat: BareRenderer) {
    const plans = this.shown.flatMap(({ plan }) => plan?.ground ? [plan] : []), { session } = this, { picture } = flat.host;
    if (!plans.length || this.painting) return;
    if (flat.waiting) return;
    const here = [cameraViewKey(session.camera), flat.answer?.reading.selectionId].join();
    if (here === this.paintedFor) return;
    this.paintedFor = here;
    this.painting = true;
    heard((async () => {
      const opened = await picture.openGround();
      if (!opened) { for (const plan of plans) plan.painted = undefined; return; }
      if (!opened.ok) { noteFault('The ground is not here yet', opened.error.kind); return; }
      const read = await picture.readGround();
      if (!read?.ok) { for (const plan of plans) plan.painted = undefined; return; }
      const [{ paintGround }, { readingOf }] = await Promise.all([import('../../engine/render/views/ground/painted.dev'), import('../../engine/render/views/ground/decode.dev')]), found = readingOf(read.value);
      for (const plan of plans) plan.painted = paintGround(found, plan.ground!);
      flat.host.redraw();
      session.markDirty();
    })().finally(() => { this.painting = false; }), 'Painting the ground');
  }

  private take(answer: NonNullable<BareRenderer['answer']>, nowMs: number) {
    const { reading } = answer, nowS = nowMs / 1000;
    if (!reading.made) return;
    this.answer = answer;
    this.takenMs = nowMs;
    this.choices = reading.choices;
    keepSince(this.since, reading.choices, nowS);
    for (const { form, plan } of this.shown) if (form?.item && plan) {
      const table = itemTable(reading, form.item, this.since, nowS);
      this.names = table.names;
      plan.items = filtered(table, reading.choices, form);
    }
    for (const { plan } of this.shown) if (plan && !plan.items) plan.items = itemTable(reading, 'world', this.since, nowS);
    this.host!.redraw();
  }

  private keepFresh(flat: BareRenderer, nowMs: number) {
    if (this.panel === 'memory' && nowMs - this.measuredMs > MEMORY_MS) { this.measuredMs = nowMs; flat.measureMemory(); }
    if (this.told && nowMs - this.toldMs < PANEL_MS) return;
    this.toldMs = nowMs;
    this.told = panelOf(this.panel!, flat, this.session.clock.now, this.beats);
  }

  private under({ values, form }: Shown): UnderPointer | undefined {
    const under = values?.under;
    if (!under || !this.pointer) return;
    const { item, value, ...rest } = under, choice = item === undefined ? undefined : this.choices[item];
    const told: UnderPointer = { ...rest, ...form?.stepped ? {} : { value } };
    if (!choice) return told;
    const { level, address, errorPx, radiusPx } = choice, since = this.since.get(level + ' ' + address), fine = cellLevel(choice);
    return { ...told, level, address, errorPx, radiusPx, ...fine !== undefined && { cellLevel: fine }, ...since !== undefined && { shownS: this.lastMs / 1000 - since } };
  }

  private readingOf(shown: Shown): LookReading {
    const { view: { id, onBare }, view, form, values, range } = shown;
    const reading: LookReading = { id, label: onBare?.label ?? view.label, ...onBare?.panel && this.told && { panel: this.told } };
    if (!form) return reading;
    const { unit, colours, stepped } = form;
    if (drawsNothing(this.session.gpu.adapter?.info)) return { ...reading, unit, note: 'The twin draws nothing, so there is nothing to measure. Open with on soft or chip' };
    const { least, most, median, share } = values ?? {};
    if (OF_SURFACES.has(form.what) && !share) reading.note = this.session.flat?.waiting ? 'The ground is not here yet' : 'No surface in the picture has this reading';
    return { ...reading, unit, colours, logarithmic: shown.plan!.logarithmic, stepped, range, shown: this.census?.shown, inside: this.census?.inside, least, most, median, share, ...form.item === 'world' && { names: this.names }, under: this.under(shown) };
  }
  readings(): LookReading[] { return this.shown.map(s => this.readingOf(s)); }
}
