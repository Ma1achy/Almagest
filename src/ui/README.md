# ui

The interface, drawn in dots over the picture.

- `digicam.ts` is its state: what is open, what the arrows do, what each list holds. No page and no clock, so tests run it.
- `paint.ts` draws it into the field of dots in `screen.ts`; `dots.ts` holds letters and icons.
- `menu-page.ts` is the main menu, outside every universe; `universe-page.ts` its pages where universes are made and kept. An address with a place, or `?menu=0`, goes past it.
- `glass.ts` puts it on the page, with plain buttons over it for fingers, Tab and screen readers.
- `schema.ts` lists the engine's controls: range, unit, help, when they show. `rows.ts` turns one into a line.
- `engine.ts` is all the interface may ask of the engine.
- `travel.ts`, `viewpoints.ts`: flights and places. `album.ts`, `capture.ts`, `download.ts`: pictures. `film-parts.ts`, `device-picker.ts`, `previews.ts`: cameras and films. `benchmark.ts`, `sounds.ts`, `say.ts`, `history.ts`.
