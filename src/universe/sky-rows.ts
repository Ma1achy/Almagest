import { AddressRows } from './address-rows';
import { asHeld, type Stored } from './sky-batch';
import { SkyGrid } from './sky-grid';

export class SkyRows {
  private rows = new AddressRows<Stored>();
  grid = new SkyGrid();

  fork() {
    const copy = new SkyRows();
    copy.rows = this.rows.fork();
    copy.grid = this.grid.fork();
    return copy;
  }

  get size() { return this.rows.size; }
  get(key: string) { return this.rows.get(key); }
  values() { return this.rows.values(); }
  snapshot() { return this.rows.fork(); }
  *held() {
    for (const row of this.values()) yield asHeld(row);
  }
  set(key: string, value?: Stored) {
    const old = this.rows.set(key, value);
    if (old && (!value || old.at.some((x, i) => value.at[i] !== x))) this.grid.change(old, true);
    if (value) this.grid.change(value, false);
  }
}
