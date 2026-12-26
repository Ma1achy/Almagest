import { expect, it } from 'vitest';
import { holds } from './beside';

it.each(['glazier', 'lampfisher', 'twain', 'grove', 'scroll'])('%s stands and moves in the shader as its makers put it', design => holds(design, expect), 600_000);
