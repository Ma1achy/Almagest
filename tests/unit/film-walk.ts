import { scheduler } from 'node:timers/promises';
import { expect } from 'vitest';
import { cameraPlace } from '../../src/core/camera';
import { viewAxes } from '../../src/engine/body/frame';
import { flightFrame } from '../../src/session/flight-frame';
import type { Destination } from '../../src/session/universe-flight';
import { numberOf, readNumber } from '../../src/names/number';
import { separationPc } from '../../src/core/frames';
import { angle, cross, dot, len, sub } from '../../src/journey/vec';
import type { FlightCourse } from '../../src/session/flight-course';
import { filmMoment } from '../../src/universe/clock';

export async function walk(path: FlightCourse, goal: Destination) {
  let prev = path.step(0), maxStep = 0, maxTurn = 0, maxRoll = 0, maxSpeedChange = 0;
  let speedPcS = 0;
  const frames = new Set<string>(), views = new Set<string>();
  for (let i = 1; i <= path.totalFrames; i++) {
    if (i % path.fps === 0) await scheduler.yield();
    const step = path.step(i);
    const { camera, frames: local } = flightFrame(goal, step, 1512, 945);
    expect(cameraPlace(camera, local)).toBe(step.eye);
    const axes = viewAxes(camera, local, goal.root);
    axes.forEach((axis, k) => expect(len(sub(step.rows[k]!, axis))).toBeLessThan(1e-12));
    if (step.target) {
      const { galaxy, star, body } = step.target;
      const address = numberOf(step.target);
      expect(address).toBeTruthy();
      expect(readNumber(address!)).toEqual({ galaxy, star: star?.in, body });
      if (step.visit) {
        expect(star?.in).toEqual(step.visit.star.in);
        expect(galaxy).toEqual(goal.disc.record.address);
        expect(step.visit.frame.id).toBe(numberOf({ galaxy, star }));
        if (body) expect(body).toBe(step.stage === 'sun' ? step.visit.sun.id : step.visit.planet.id);
      } else if (step.galaxy) expect(galaxy).toEqual(step.galaxy.record.address);
    }
    const [right, down, back] = step.rows;
    frames.add(step.eye.frame.kind);
    views.add(step.view);
    for (const axis of step.rows) expect(len(axis)).toBeCloseTo(1, 12);
    expect(dot(down, back)).toBeCloseTo(0, 12);
    expect(dot(cross(right, down), back)).toBeCloseTo(1, 12);
    expect(step.moment).toBe(filmMoment(0n, i, 1 / path.fps));
    const distance = separationPc(prev.eye, step.eye), size = Math.min(prev.nearPc, step.nearPc);
    const speed = len(distance) * path.fps;
    const change = Math.abs(speed - speedPcS) / size;
    maxSpeedChange = Math.max(maxSpeedChange, change);
    speedPcS = speed;
    maxStep = Math.max(maxStep, len(distance) / size);
    maxTurn = Math.max(maxTurn, angle(back, prev.rows[2]));
    maxRoll = Math.max(maxRoll, Math.abs(dot(sub(right, prev.rows[0]), down)));
    prev = step;
  }
  expect([...frames]).toEqual(['universe','galaxy','system','body']);
  expect(maxStep).toBeLessThan(.14);
  expect(maxTurn).toBeLessThan(.09);
  expect(maxSpeedChange).toBeLessThan(.3);
  expect(maxRoll).toBeLessThan(.003);
  return views;
}
