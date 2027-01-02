import { attemptAsync, type Result } from '../../core/result';
import { heard, noteFault } from '../../core/workers/spawn';
import { doorLink, markDoor } from '../../names/picture/doors/codec';
import { addressFromSave, dateCaption, encodeBase64 } from '../../names/picture/doors/save-place';
import { decodePng } from '../../names/picture/png';
import { DESIGNS, OFFERED, type Design } from '../../names/print/index';
import type { UniverseSave } from '../../names/saving/write';
import type { Row } from '../drawing/rows/index';
import type { SoundId } from '../sound/index';
import { PictureAlbum, type AlbumEntry } from './album';

export interface CapturedPicture {
  readonly png: Uint8Array;
  readonly save: UniverseSave;
  readonly name?: string;
}

export type PictureHostFault = { readonly kind: string; readonly message: string };

export interface PicturesHost {
  readonly album: PictureAlbum;
  readonly baseUrl?: string;
  nowMs(): number;
  capture?(): Promise<Result<CapturedPicture, PictureHostFault>>;
  openFile?(): void;
  openDoor(save: UniverseSave): Promise<Result<void, PictureHostFault>>;
  copyText?(text: string): Promise<boolean>;
  download(blob: Blob, name: string): void;
  tell(text: string, colour?: 'white' | 'green' | 'amber', ms?: number): void;
  sound(id: SoundId): void;
  touch(): void;
  openSlot(id: number): void;
  back(): void;
}

export class PicturesPage {
  private sureId = 0;
  private designIndex = 0;

  constructor(private readonly host: PicturesHost) {}

  title(slot?: string): string {
    if (!slot) return 'Pictures';
    return this.host.album.of(Number(slot))?.name ?? 'Picture';
  }

  rows(slot?: string): Row[] {
    if (!slot) return this.albumRows();
    const entry = this.host.album.of(Number(slot));
    return entry ? this.entryRows(entry) : [];
  }

  private albumRows(): Row[] {
    const rows: Row[] = [];
    if (this.host.capture) {
      rows.push({ id: 'picture-take', name: 'Take picture', run: () => this.take(), does: 'Take' });
    }
    if (this.host.openFile) {
      rows.push({ id: 'picture-open', name: 'Open a picture', run: () => this.host.openFile!(), does: 'Open' });
    }
    for (const [index, entry] of this.host.album.list.entries()) {
      const changes = entry.changesCount > 0 ? `, ${entry.changesCount} ch.` : '';
      rows.push({
        id: `picture-${entry.id}`,
        name: entry.name,
        text: `${entry.date}, Seed ${entry.seed}${changes}`,
        ...(index === 0 && rows.length > 0 ? { apart: true } : {}),
        run: () => { this.sureId = 0; this.host.openSlot(entry.id); },
        does: 'More',
      });
    }
    if (this.host.album.list.some(entry => entry.pngBase64)) {
      rows.push({ id: 'picture-export', name: 'Export album', run: () => this.exportAll(), does: 'Save', apart: true });
    }
    return rows;
  }

  private entryRows(entry: AlbumEntry): Row[] {
    const sure = this.sureId === entry.id;
    const design = OFFERED[this.designIndex]!;
    const stepDesign = (delta: number) => {
      this.designIndex = (this.designIndex + delta + OFFERED.length) % OFFERED.length;
      this.host.touch();
    };
    return [
      { id: 'picture-go', name: 'Go back there', text: entry.date, run: () => this.goBack(entry), does: 'Open' },
      { id: 'picture-rename', name: 'Rename', text: entry.name, typed: entry.name, type: text => this.rename(entry, text) },
      { id: 'picture-link', name: 'Copy link', run: () => this.copyLink(entry), does: 'Copy' },
      ...(entry.pngBase64 ? [
        { id: 'picture-save', name: 'Save picture', run: () => this.savePng(entry), does: 'Save' },
        { id: 'picture-print', name: 'Print code', text: design, says: DESIGNS[design], step: stepDesign, run: () => this.printPng(entry, design), does: 'Save' },
      ] : []),
      { id: 'picture-delete', name: 'Delete', ...(sure ? { text: 'Sure?' } : {}), run: () => this.remove(entry), does: 'Delete', apart: true },
    ];
  }

  take(): void {
    if (!this.host.capture) return;
    heard(this.takeAsync(), 'Could not take the picture');
  }

  async takeAsync(): Promise<AlbumEntry | null> {
    if (!this.host.capture) return null;
    const shot = await this.host.capture();
    if (!shot.ok) {
      this.host.sound('no');
      this.host.tell(shot.error.message, 'amber', 6000);
      return null;
    }
    const { png, save, name } = shot.value;
    const marked = await markDoor(png, save);
    if (!marked.ok) {
      this.host.sound('no');
      this.host.tell(marked.error.message, 'amber', 6000);
      return null;
    }
    const link = doorLink(save, { base: this.host.baseUrl });
    if (!link.ok) {
      this.host.sound('no');
      this.host.tell(link.error.message, 'amber', 6000);
      return null;
    }
    const decoded = await decodePng(marked.value);
    if (!decoded) {
      this.host.sound('no');
      this.host.tell('The captured picture could not be read', 'amber');
      return null;
    }
    const place = addressFromSave(save);
    const added = this.host.album.add({
      name: name?.trim() || save.name || place,
      place,
      seed: save.seed,
      moment: String(save.moment),
      date: dateCaption(save.moment),
      changesCount: save.changes.length + save.tiles.length,
      widthPx: decoded.width,
      heightPx: decoded.height,
      whenMs: this.host.nowMs(),
      link: link.value,
      pngBase64: encodeBase64(marked.value),
    });
    if (!added.ok) {
      this.host.sound('no');
      this.host.tell(added.error.message, 'amber', 8000);
      return null;
    }
    this.host.sound('shutter');
    this.host.tell('Picture saved to album', 'green');
    this.host.touch();
    return added.value;
  }

  private goBack(entry: AlbumEntry): void {
    heard(this.goBackAsync(entry), 'Could not open the picture');
  }

  async goBackAsync(entry: AlbumEntry): Promise<boolean> {
    const save = await this.host.album.saveOf(entry.id);
    if (!save.ok) {
      this.host.sound('no');
      this.host.tell(save.error.message, 'amber', 6000);
      return false;
    }
    const opened = await this.host.openDoor(save.value);
    if (!opened.ok) {
      this.host.sound('no');
      this.host.tell(opened.error.message, 'amber', 6000);
      return false;
    }
    this.host.sound('ok');
    this.host.tell(entry.name, 'green');
    return true;
  }

  private rename(entry: AlbumEntry, text: string): boolean {
    const renamed = this.host.album.rename(entry.id, text);
    if (!renamed.ok) {
      this.host.tell(renamed.error.message, 'amber', 6000);
      return false;
    }
    this.host.touch();
    return true;
  }

  private copyLink(entry: AlbumEntry): void {
    const finish = (ok: boolean) => {
      this.host.sound(ok ? 'ok' : 'no');
      this.host.tell(ok ? 'Link copied' : 'Could not copy the link', ok ? 'green' : 'amber');
    };
    if (!this.host.copyText) return finish(false);
    const pending = attemptAsync(() => this.host.copyText!(entry.link), cause => ({ kind: 'copy', cause } as const));
    heard(pending.then(result => {
      if (!result.ok) noteFault('Could not copy the picture link', String(result.error.cause));
      finish(result.ok && result.value);
    }), 'Could not show link copy status');
  }

  private savePng(entry: AlbumEntry): void {
    const bytes = this.host.album.pngOf(entry.id);
    if (!bytes.ok) {
      this.host.sound('no');
      this.host.tell(bytes.error.message, 'amber', 6000);
      return;
    }
    this.host.download(new Blob([bytes.value.slice()], { type: 'image/png' }), `almagest-${entry.seed}-${entry.date}.png`);
    this.host.sound('ok');
    this.host.tell('Picture downloaded', 'green');
  }

  private printPng(entry: AlbumEntry, design: Design): void {
    heard(this.printPngAsync(entry, design), 'Could not print the picture');
  }

  async printPngAsync(entry: AlbumEntry, design: Design): Promise<boolean> {
    const bytes = this.host.album.pngOf(entry.id);
    if (!bytes.ok) {
      this.host.sound('no');
      this.host.tell(bytes.error.message, 'amber', 6000);
      return false;
    }
    const save = await this.host.album.saveOf(entry.id);
    if (!save.ok) {
      this.host.sound('no');
      this.host.tell(save.error.message, 'amber', 6000);
      return false;
    }
    const printed = await markDoor(bytes.value, save.value, {
      hidden: true,
      print: { design, name: entry.name, base: this.host.baseUrl ?? '' },
    });
    if (!printed.ok) {
      this.host.sound('no');
      this.host.tell(printed.error.message, 'amber', 6000);
      return false;
    }
    this.host.download(new Blob([printed.value.slice()], { type: 'image/png' }), `almagest-${entry.seed}-${design}.png`);
    this.host.sound('ok');
    this.host.tell(`Printed (${design})`, 'green');
    return true;
  }

  private exportAll(): void {
    heard(this.host.album.exportZip().then(result => {
      if (!result.ok) {
        this.host.sound('no');
        this.host.tell(result.error.message, 'amber', 6000);
        return;
      }
      this.host.download(result.value, 'almagest-album.zip');
      this.host.sound('ok');
      this.host.tell('Album exported', 'green');
    }), 'Could not export the album');
  }

  private remove(entry: AlbumEntry): void {
    if (this.sureId !== entry.id) {
      this.sureId = entry.id;
      this.host.sound('no');
      this.host.touch();
      return;
    }
    const dropped = this.host.album.drop(entry.id);
    if (!dropped.ok) {
      this.host.sound('no');
      this.host.tell(dropped.error.message, 'amber', 6000);
      return;
    }
    this.sureId = 0;
    this.host.back();
    this.host.sound('back');
    this.host.tell('Deleted', 'green');
  }
}
