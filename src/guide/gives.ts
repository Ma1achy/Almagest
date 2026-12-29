export {};

export interface GuideEntry { readonly id: string; readonly layer: string; readonly title: string; readonly found: boolean }
export interface Guide { entries(layer?: string): readonly GuideEntry[] }

declare module '../universe/address/faces' {
  interface Faces { readonly guide: Face<Guide> }
}
