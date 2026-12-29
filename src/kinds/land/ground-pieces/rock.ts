import { substance } from '../../../core/physics/matter/substances/index';
import { materialRow } from '../../../core/physics/matter/types';
import { KINDS } from '../../../engine/simulate/matter/kinds';
import type { Maker } from '../../../makers/land/local-ground/core';

// source: local-ground/valley/src/valley.rs and rust/src/places/places{2,3}.rs, single lithologies
const single = {
  valley: KINDS.limestone(),
  tor: KINDS.granite(),
  columns: KINDS.basalt(),
  europa: KINDS.ice(),
  salt: KINDS['salt crust'](),
};
const mixed = materialRow({
  sub: [substance('maker colour 1'), substance('maker colour 2'), substance('maker colour 3'), substance('maker dark')],
});

export const keyed = (maker: Maker): maker is keyof typeof single => Object.hasOwn(single, maker);

export function pieceRock(maker: Maker) {
  return keyed(maker) ? single[maker] : mixed;
}
