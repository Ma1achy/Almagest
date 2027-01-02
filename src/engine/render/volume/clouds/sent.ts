import type { FlatSpace } from '../../debug-picture/scene';
import { onceIfLarge, StoredTable } from '../../picture/stored-table';
import type { VolumeShelf } from '../../picture/volume-shelf';
import type { VolumeBoundRecord, VolumeSpace } from '../march/layout';

type Sent = Omit<VolumeBoundRecord, 'extras'> & { readonly mark: number; readonly tables: readonly string[] };
type Clouded = FlatSpace & Partial<VolumeSpace>;
type OnTheWay = FlatSpace & { readonly volumes?: readonly (VolumeBoundRecord | Sent)[] };

// source: OURS, the tables of a cloud go over to the page once and its record with every answer, so that a sky that stands is the same record there too and is not sent to the chip anew
export class SentClouds {
  private readonly marks = new WeakMap<object, number>();
  private last = 0;
  private known = new Map<number, VolumeBoundRecord>();

  private markOf(thing: object): number {
    const mark = this.marks.get(thing) ?? ++this.last;
    this.marks.set(thing, mark);
    return mark;
  }

  without(spaces: readonly Clouded[], shelf: VolumeShelf): OnTheWay[] {
    return spaces.map(space => space.volumes ? { ...space, volumes: space.volumes.map(record => {
      const { extras, ...rest } = record;
      return extras ? { ...rest, mark: this.markOf(record), tables: extras.map(data => shelf.hold(data instanceof StoredTable ? data : { key: 'clouds/table/' + this.markOf(data), revision: 0, data, ...onceIfLarge(data) })) } : record;
    }) } : space);
  }

  with(spaces: readonly OnTheWay[], shelf: VolumeShelf): Clouded[] {
    const known = new Map<number, VolumeBoundRecord>();
    const whole = (sent: VolumeBoundRecord | Sent): VolumeBoundRecord => {
      if (!('tables' in sent)) return sent;
      const { mark, tables, ...rest } = sent, extras = tables.flatMap((key): (Float32Array | StoredTable)[] => { const table = shelf.get(key); return table instanceof StoredTable ? [table] : table ? [table.data] : []; }), before = this.known.get(mark);
      const record = before?.extras?.length === extras.length && extras.every((data, i) => data === before.extras![i]) ? before : { ...rest, extras };
      known.set(mark, record);
      return record;
    };
    const out = spaces.map(space => space.volumes ? { ...space, volumes: space.volumes.map(whole) } : space as Clouded);
    this.known = known;
    return out;
  }
}
