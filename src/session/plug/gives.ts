import type { OrderedLaw } from '../../universe/common';

export interface RecipeRow { readonly system: string; readonly id: string; readonly law: OrderedLaw; readonly value: number }
export interface Recipe { readonly rows: readonly RecipeRow[] }

declare module '../../universe/address/faces' {
  interface Faces { readonly recipe: Face<Recipe> }
}
