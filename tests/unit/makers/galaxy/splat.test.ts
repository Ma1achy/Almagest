import { afterEach } from 'vitest';
import { checkBuffers } from './splat/buffers';
import { checkOrbits } from './splat/orbits';
import { checkContinuity } from './splat/continuity';
import { checkOptics } from './splat/optics';
import { checkDynamics } from './splat/dynamics';

afterEach(() => new Promise<void>(resolve => setImmediate(resolve)));

checkBuffers();
checkOrbits();
checkContinuity();
checkOptics();
checkDynamics();
