import type { ShellScene as Scene } from '../../engine/volume/shell-scene';
import type { Shell } from './population';

export type ShellScene = Scene<Shell>;
export type Placed = ShellScene['shells'][number];
export type Slot = NonNullable<Placed['slot']>;
