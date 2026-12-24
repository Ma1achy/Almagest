/** The real interface on a page whose engine draws nothing: only where a hand's events go matters here. */
import { startInterface } from '../../src/app/interface';
import { stepFlyCamera } from '../../src/core/camera';
import { rig } from '../unit/interface/rig';

const { digicam: m, glass } = startInterface(), { engine, session } = rig(720, 450);
m.attach(engine); m.out.benchmark = { suites: [['quick', 'Quick']], run() {} };
let last = performance.now();
const turn = (now: number) => { const { fast, ...keys } = glass.read(now); const dt = (now - last) / 1000, input = engine.tick(dt, keys, fast); if (session.camera.mode === 'fly') stepFlyCamera(session.camera, input, dt, [], session.flightFrames()); last = now; glass.follow(true); requestAnimationFrame(turn); };
requestAnimationFrame(turn);
Object.assign(window, { eye: () => { const c = session.camera; return JSON.stringify([c.inclDeg, c.azDeg, c.panGal, c.orbitDistance, c.flyPos, c.flyQuat, c.flySpeed, c.zoom]); } });
