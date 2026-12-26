import { expect, it } from 'vitest';
import { holds } from './beside';

it.each(['threestep', 'weir', 'moorling', 'veil', 'deadfall'])('%s stands and moves in the shader as its makers put it', design => holds(design, expect), 600_000);
