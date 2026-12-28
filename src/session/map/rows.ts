import type { FlatScene } from '../../engine/render/debug-picture/scene';

type Group = 'lines' | 'marks' | 'letters';

export class SystemRows {
  private out?: FlatScene;
  private space = -1;
  private key = -1;
  private readonly ranges;

  constructor(...groups: Group[]) {
    this.ranges = groups.map(group => ({ group, first: 0, end: 0, pass: -1 }));
  }

  keep(out: FlatScene, space: number, key: number) {
    let same = !out.owners && this.out === out && this.space === space && this.key === key;
    for (const range of this.ranges) {
      const rows = out[range.group];
      if (rows.count !== range.first || rows.pass !== range.pass + 1) same = false;
      range.first = rows.count;
    }
    this.out = out;
    this.space = space;
    this.key = key;
    if (same) {
      for (const range of this.ranges) {
        out[range.group].count = range.end;
        range.pass++;
      }
    }
    return same;
  }

  finish() {
    for (const range of this.ranges) {
      const rows = this.out![range.group];
      range.end = rows.count;
      range.pass = rows.pass;
    }
  }
}
