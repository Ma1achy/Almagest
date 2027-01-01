import type { FlatSpace } from '../debug-picture/scene';
import type { FlatFrame } from '../frame/hosts';

export interface LitBody { readonly hookId: number; readonly address: string; readonly turn?: string }

export const litBodies = <Space extends FlatSpace>(hookId: number, of: (space: Partial<Space>) => readonly { readonly address: string }[] | undefined) =>
  ({ scene }: FlatFrame): readonly LitBody[] => scene.spaces.flatMap(space => (of(space as Partial<Space>) ?? []).map(({ address }) => ({ hookId, address })));
