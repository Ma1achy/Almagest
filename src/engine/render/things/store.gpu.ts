import type { MaterialRow } from '../../../core/physics/matter/types';
import { NONE } from '../../../core/physics/matter/types';
import { succeeded, type Result } from '../../../core/result';
import { INSTANCE_WORDS, type CrowdArchetypeSpec, type PackedInstances } from '../crowds/types';
import { ChipStore } from '../memory/arena.gpu';
import type { CopyBudget } from '../memory/room';
import { defaultStoreBudget } from '../memory/ledger';
import type { AllocationHandle, StoreFault } from '../memory/types';
import type { Passing } from '../../run/level/passing';
import { Arrivals } from './arrivals';
import { outdone } from './levels';
import type { SolidForm, SolidItem, SolidScene } from './scene';

const OWNER = 'things';
const UPLOAD_BYTES = 16 << 20;
interface Row { readonly item: SolidItem; readonly key: string }
export interface LaidForms { readonly archetypes: readonly CrowdArchetypeSpec[]; readonly buckets: readonly { readonly form: SolidForm; readonly level: number; readonly made: number; readonly corners: number }[] }

export class ThingStore {
  private readonly rows = new Map<string, Row>();
  private readonly held = new Set<string>();
  private serial = 0;
  private counting = 0;
  private table: number[] = [];
  private tableKey = '';
  private laid = '';
  private placed?: PackedInstances & { readonly items: readonly SolidItem[] };
  private clock?: Passing;
  private uploading = false;
  get waiting(): boolean {
    return this.uploading || this.store.changing || !!this.clock && this.store.due(this.clock.nowS);
  }
  readonly arrivals = new Arrivals();
  without: readonly string[] = [];

  private constructor(readonly store: ChipStore) {}

  static open(device: GPUDevice): Result<ThingStore, StoreFault> {
    const limit = Math.min(device.limits.maxBufferSize, device.limits.maxStorageBufferBindingSize), usual = defaultStoreBudget(limit);
    const meshVertexBytes = Math.min(limit, 128 << 20), meshIndexBytes = Math.min(limit, 32 << 20);
    const opened = ChipStore.open(device, { ...usual, totalBytes: meshVertexBytes + meshIndexBytes, meshVertexBytes, meshIndexBytes,
      maxUploadBytesPerFrame: UPLOAD_BYTES, instanceBytes: 16, brickSlots: 1, brickSlotBytes: 16, pageSlots: 1, pageSlotBytes: 16, textureSlots: 1, textureSlotBytes: 4 });
    return opened.ok ? succeeded(new ThingStore(opened.value)) : opened;
  }

  private stage(key: string, words: Uint32Array<ArrayBuffer>, index: Uint32Array<ArrayBuffer> | undefined, frame: number, priority: number, coarse: boolean): Result<AllocationHandle, StoreFault> {
    const { ledger } = this.store;
    if (ledger.has('mesh', key)) return ledger.touch('mesh', key, frame);
    const primaryData = words.length ? words : new Uint32Array(1);
    this.held.add(key);
    return this.store.claimAndStage({ kind: 'mesh', key, owner: OWNER, bytes: primaryData.byteLength, secondaryBytes: Math.max(4, index?.byteLength ?? 4), coarse, pinned: true, frame, remakeMs: 4 },
      { kind: 'mesh', key, priority, primaryData, secondaryData: index?.length ? index : new Uint32Array(1) });
  }

  private release(key: string, frame: number): Result<unknown, StoreFault> {
    this.held.delete(key);
    return this.store.ledger.has('mesh', key) ? this.store.ledger.drop('mesh', key, frame) : succeeded(undefined);
  }

  empty(frame: number, clock?: Passing, copies?: CopyBudget): StoreFault | undefined {
    if (this.held.size) {
      this.store.ledger.clear();
      this.held.clear();
      this.rows.clear();
      this.counting = 0;
      this.table = [];
      this.tableKey = '';
      this.placed = undefined;
      this.without = [];
    }
    return this.flush(frame, clock, copies);
  }

  private flush(frame: number, clock?: Passing, copies?: CopyBudget): StoreFault | undefined {
    this.clock = clock;
    const flushed = this.store.flushUploads(frame, UPLOAD_BYTES, clock?.nowS, copies);
    this.uploading = flushed.ok && flushed.value.remainingItems > 0;
    return flushed.ok ? undefined : flushed.error;
  }

  update(scene: SolidScene, material: (row: MaterialRow) => number, frame: number, clock?: Passing, copies?: CopyBudget): StoreFault | undefined {
    let fault: StoreFault | undefined;
    const tell = (result: Result<unknown, StoreFault>) => { if (!result.ok) fault ??= result.error; };
    const wanted = new Set<string>(), without: string[] = [];
    for (const form of scene.forms) for (const level of form?.levels ?? []) if (level.mesh) wanted.add(level.mesh);
    for (const key of this.held) {
      if (key.startsWith('row/') || key.startsWith('counting/') || key === this.tableKey) continue;
      if (!wanted.has(key) || !scene.meshes.has(key)) tell(this.release(key, frame));
    }
    for (const [key, item] of scene.items) {
      const row = this.rows.get(key);
      if (row?.item === item) continue;
      if (row) tell(this.release(row.key, frame));
      this.rows.set(key, { item, key: 'row/' + this.serial++ });
    }
    for (const [key, row] of this.rows) if (!scene.items.has(key)) { tell(this.release(row.key, frame)); this.rows.delete(key); }
    for (const row of this.rows.values()) tell(this.stage(row.key, row.item.words, undefined, frame, 0, true));
    let corners = 0;
    for (const form of scene.forms) for (const level of form?.levels ?? []) if (!level.mesh || !scene.meshes.get(level.mesh)?.index.length) corners = Math.max(corners, level.corners);
    const counting = corners ? 2 ** Math.ceil(Math.log2(corners)) : 0;
    if (counting !== this.counting) {
      if (this.counting) tell(this.release('counting/' + this.counting, frame));
      this.counting = counting;
    }
    if (this.counting) tell(this.stage('counting/' + this.counting, new Uint32Array(1), Uint32Array.from({ length: this.counting }, (_, i) => i), frame, 0, true));
    for (const mesh of [...scene.meshes.values()].filter(({ key }) => wanted.has(key)).sort((a, b) => a.words.length - b.words.length)) {
      const staged = this.stage(mesh.key, mesh.words, mesh.index, frame, mesh.words.length, mesh.words.length < 1 << 15);
      if (!staged.ok && staged.error.kind === 'budget-exceeded') without.push(mesh.key);
      tell(staged);
    }
    this.without = without;
    const table = scene.materials.map(material);
    if (table.length !== this.table.length || table.some((row, i) => row !== this.table[i])) {
      if (this.tableKey) tell(this.release(this.tableKey, frame));
      this.table = table;
      this.tableKey = 'materials/' + this.serial++;
    }
    if (table.length) tell(this.stage(this.tableKey, Uint32Array.from(table), undefined, frame, -1, true));
    const uploadFault = this.flush(frame, clock, copies);
    return uploadFault ?? fault;
  }

  get tablesReady(): boolean {
    return (!this.table.length || this.ready(this.tableKey)) && (!this.counting || this.ready('counting/' + this.counting));
  }

  get materials(): number { return (this.store.ledger.get('mesh', this.tableKey)?.offset ?? 0) / 4; }
  private ready(key: string): boolean { return this.store.ledger.isReady('mesh', key); }

  forms(scene: SolidScene, passing?: Passing): LaidForms {
    const { arrivals } = this;
    const { ledger } = this.store, counting = (ledger.get('mesh', 'counting/' + this.counting)?.secondaryOffset ?? 0) / 4;
    const buckets: LaidForms['buckets'][number][] = [];
    const archetypes = scene.forms.map((form, at): CrowdArchetypeSpec => {
      const here = form.levels.filter(({ needs }) => needs.every(key => this.ready(key))).sort((a, b) => a.level - b.level), ripe = arrivals.ripe(at, here, passing);
      // source: OURS, a stand-in goes only when the mesh that outdoes it has come in whole
      const made = form.levels.filter(({ needs }) => needs.length), meshes = made.filter(one => ripe[here.indexOf(one)] === 1);
      const levels = form.levels.filter(one => !outdone(one, meshes, form.settled && meshes.length === made.length));
      return {
      key: String(at), emittedWm2Sr: [0, 0, 0], transmission: 0, pointRadiusM: 0,
      lods: levels.map(one => {
        const { level, errorM, mesh, corners } = one;
        const handle = mesh ? ledger.get('mesh', mesh) : undefined, made = mesh ? scene.meshes.get(mesh) : undefined;
        const share = ripe[here.indexOf(one)] ?? 0, resident = share > 0, listed = !!made?.index.length;
        buckets.push({ form, level, made: (handle?.offset ?? 0) / 4, corners });
        return { key: at + '/' + level, indexCount: resident ? corners : 0, firstIndex: listed ? (handle?.secondaryOffset ?? 0) / 4 : counting, baseVertex: 0, resident, ripe: share, errorM, lowerM: 0 };
      }),
    }; });
    return { archetypes, buckets };
  }

  crowd(scene: SolidScene, light: (frame: string) => number) {
    const items: SolidItem[] = [], bases: number[] = [];
    for (const { item, key } of this.rows.values()) if (this.ready(key)) { items.push(item); bases.push(this.store.ledger.get('mesh', key)!.offset / 4); }
    const laid = scene.version + '/' + bases.join();
    if (this.placed && laid === this.laid) return this.placed;
    let count = 0;
    for (const item of items) count += item.placed.length / INSTANCE_WORDS;
    const data = new Float32Array(Math.max(1, count) * INSTANCE_WORDS), words = new Uint32Array(data.buffer);
    let at = 0;
    items.forEach((item, cell) => {
      data.set(item.placed, at);
      const flags = light(item.frame) << 8, base = bases[cell]!;
      for (const end = at + item.placed.length; at < end; at += INSTANCE_WORDS) {
        words[at + 17] = cell;
        words[at + 19]! |= flags;
        for (let k = 20; k < 24; k++) if (words[at + k] !== NONE) words[at + k]! += base;
      }
    });
    this.laid = laid;
    return this.placed = { data, count, items };
  }

  destroy(): void { this.store.destroy(); }
}
