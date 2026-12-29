/** What was changed of a galaxy, each with a box to switch it, and what can be done with all of it. It comes with the engine. */
import type { Digicam } from './digicam';
import type { Control, Value } from './schema';
import { textOf, type Row } from './rows';

export class ChangesPage {
  constructor(private readonly m: Digicam) {}
  /** Changes that are switched off for now: what they were set to. They belong to one galaxy. */
  private off = new Map<string, { control: Control; value: Value }>(); private offOf = '';
  /** Every change with a box to switch it, then what can be done with all of them. */
  rows(): Row[] {
    const e = this.m.engine!, of = e.session.activeScenario.id + '/' + e.session.params.seed, on = e.changes(), go = (work: () => void) => () => { work(); this.m.sound('detent'); this.m.touch(); };
    if (this.offOf !== of) { this.offOf = of; this.off.clear(); }
    for (const x of on) this.off.delete(x.control.id);
    const line = (control: Control, was: Value, value: Value, chosen: boolean, run: () => void): Row => ({ id: 'was-' + control.id, name: control.label, text: textOf(control, value), was: { text: textOf(control, was) }, chosen, run: go(run), does: chosen ? 'Off' : 'On' });
    const all: Row[] = [...on.map(({ control: c, was, is }) => line(c, was, is, true, () => { this.m.edits.write(c, was, false); this.off.set(c.id, { control: c, value: is }); })),
      ...[...this.off.values()].map(({ control: c, value }) => line(c, c.read!(), value, false, () => { this.off.delete(c.id); this.m.edits.write(c, value, false); }))].sort((a, b) => e.controls.findIndex(c => 'was-' + c.id === a.id) - e.controls.findIndex(c => 'was-' + c.id === b.id));
    if (!all.length) return [];
    return [...all,
      ...(on.length ? [{ id: 'undo-all', name: 'Undo all', run: go(() => { e.history.edit(() => { for (const x of on) x.control.write!(x.was); }); this.off.clear(); e.changed(); this.m.tell('All undone'); }), does: 'Undo', apart: true }] : []),
      { id: 'keep', name: 'Keep', run: () => this.m.heard(this.m.shoot(true), 'Not kept'), does: 'Keep', apart: !on.length },
      { id: 'link', name: 'Copy link', run: () => this.m.heard(this.m.copyLink(), 'Not copied'), does: 'Copy' }];
  }
}
