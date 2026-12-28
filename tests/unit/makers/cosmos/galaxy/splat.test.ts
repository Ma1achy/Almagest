import { afterEach } from 'vitest';
import { checkBuffers } from './scene/buffers';
import { checkOrbits } from './scene/orbits';
import { checkContinuity } from './scene/continuity';
import { checkOptics } from './scene/optics';
import { checkDynamics } from './scene/dynamics';

afterEach(() => new Promise<void>(resolve => setImmediate(resolve)));

checkBuffers();
checkOrbits();
checkContinuity();
checkOptics();
checkDynamics();
