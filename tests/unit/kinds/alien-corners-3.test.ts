import { expect, it } from 'vitest';
import { holds } from './beside';

it.each(['dabble', 'coatrack', 'cortege'])('%s stands and moves in the shader as its makers put it', design => holds(design, expect), 600_000);
