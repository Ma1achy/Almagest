export type WeatherError =
  | { readonly kind: 'invalid-direction'; readonly length: number }
  | { readonly kind: 'invalid-altitude'; readonly altitudeM: number }
  | { readonly kind: 'no-atmosphere'; readonly surfacePressurePa: number }
  | { readonly kind: 'climate-not-in-yet' }
  | { readonly kind: 'invalid-span'; readonly startTicks: bigint; readonly endTicks: bigint }
  | { readonly kind: 'invalid-tile'; readonly reason: string };
