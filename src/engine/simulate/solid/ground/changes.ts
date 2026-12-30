import type { Moment } from '../../../../universe/time/clock';

interface ChangeWindow {
  readonly version: number;
  readonly since?: Moment;
  readonly until?: Moment;
}

interface DatedChanges {
  readonly records: readonly { readonly since: string }[];
  readonly placements?: DatedChanges['records'];
  readonly tileDates?: readonly (Moment | undefined)[];
  readonly version: number;
}

export function changeWindow(changes: DatedChanges, moment: Moment): ChangeWindow {
  let since: Moment | undefined, until: Moment | undefined;
  for (const at of [...[...changes.records, ...changes.placements ?? []].map(record => BigInt(record.since)), ...changes.tileDates ?? []]) {
    if (at === undefined) continue;
    if (at <= moment) {
      if (since === undefined || at > since) since = at;
    } else if (until === undefined || at < until) until = at;
  }
  return { version: changes.version, since, until };
}

export function inWindow({ version, since, until }: ChangeWindow, revision: number, moment: Moment): boolean {
  return revision === version && (since === undefined || since <= moment) && (until === undefined || moment < until);
}
