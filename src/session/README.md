# session

One running engine without an interface. `renderer-session.ts` holds the state (parameters, camera, instrument, time) and hands it to the renderer; `frame-loop.ts` decides when a frame is drawn and sleeps when nothing changes; `defaults.ts` is the state a visit starts with; `universe.ts` places the scene among the galaxies of the catalogue; `missing-light.ts` lists the light that the drawn bands leave out. The page and the headless entry use the same session.
