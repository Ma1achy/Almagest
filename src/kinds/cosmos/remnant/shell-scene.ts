import type { ShellScene as Scene } from '../../../engine/render/volume/scene/shell';
import type { Shell } from '../../../makers/cosmos/galaxy/physics/remnant/population';

export type ShellScene = Scene<Shell>;
export type Placed = ShellScene['shells'][number];
export type Slot = NonNullable<Placed['slot']>;
