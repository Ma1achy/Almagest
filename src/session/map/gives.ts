export {};

export interface MapSign { readonly address: string; readonly name: string; readonly kind: string; readonly brightness: number }
export interface MapOf { signs(most: number): readonly MapSign[] }

declare module '../../universe/address/faces' {
  interface Faces { readonly map: Face<MapOf> }
}
