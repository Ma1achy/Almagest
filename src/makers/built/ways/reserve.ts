import { seconds, steps, type Moment } from '../../../universe/time/clock';

export interface CrossingWindow {
  readonly resource: string;
  readonly enterAfter: Moment;
  readonly leaveAfter: Moment;
}

interface BookedWindow { readonly from: Moment; readonly until: Moment }
interface LaneLeader {
  readonly start: Moment;
  readonly end: Moment;
  readonly speedMps: number;
  readonly lengthM: number;
  readonly gapM: number;
}

export const ceilingSteps = (durationS: number): Moment => steps(durationS) + 1n;

export class WayReservations {
  private readonly leaders = new Map<string, LaneLeader>();
  private readonly windows = new Map<string, BookedWindow[]>();

  book(asked: {
    readonly wanted: Moment;
    readonly lane: string;
    readonly roadLengthM: number;
    readonly speedMps: number;
    readonly lengthM: number;
    readonly gapM: number;
    readonly windows: readonly CrossingWindow[];
  }): { readonly start: Moment; readonly end: Moment } {
    const { roadLengthM, speedMps, lengthM, gapM, windows } = asked;
    let start = asked.wanted;
    const leader = this.leaders.get(asked.lane);
    if (leader) {
      // source: The distance between two constant-speed carriers is affine while both are in the lane.
      const gap = (leader.lengthM + lengthM) / 2 + Math.max(gapM, leader.gapM);
      const atEntrance = leader.start + ceilingSteps(gap / leader.speedMps);
      const atExit = leader.end - steps(Math.max(0, roadLengthM - gap) / speedMps);
      const clear = gap >= roadLengthM ? leader.end : atEntrance > atExit ? atEntrance : atExit;
      if (clear > start) start = clear;
    }

    for (;;) {
      let next = start;
      for (const window of windows) {
        const from = start + window.enterAfter, until = start + window.leaveAfter;
        for (const busy of this.windows.get(window.resource) ?? []) {
          if (until <= busy.from) break;
          if (from < busy.until) {
            const after = busy.until - window.enterAfter;
            if (after > next) next = after;
          }
        }
      }
      if (next === start) break;
      start = next;
    }

    const end = start + ceilingSteps(roadLengthM / speedMps);
    this.leaders.set(asked.lane, { start, end, speedMps, lengthM, gapM });
    for (const window of windows) {
      const booked = { from: start + window.enterAfter, until: start + window.leaveAfter };
      const list = this.windows.get(window.resource);
      if (!list) this.windows.set(window.resource, [booked]);
      else {
        const after = list.findIndex(busy => busy.from > booked.from);
        if (after < 0) list.push(booked);
        else list.splice(after, 0, booked);
      }
    }
    return { start, end };
  }
}

export const metresSince = (start: Moment, now: Moment, speedMps: number) => seconds(now - start) * speedMps;
