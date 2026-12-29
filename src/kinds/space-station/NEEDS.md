# What the engine lacks for things that stand on no ground

Asked by `space-station` and `space-ship`, in the order of what matters most. Neither kind works round any of it with a copy of its own.

1. **A place on an orbit.** `Item.place` is fixed in its frame. Wanted: a place may be a function of the clock given by plain numbers (the world's frame that does not turn, a Kepler ellipse, a rule for its stance: one side to the world, or fixed among the stars, or along its push), worked out once a frame with the camera, not as a new item or an edit. The orbits of worlds have this law already; it should be the same one.
2. **A point when far.** Under 0.4 pixel in radius a thing is left out (`LEAST_PX`). A station is a bright moving star from the ground, so it must go on as a point with its light: area, mean reflectance and phase are known from level 0. It should enter the one pass for point sources, and fade into eclipse.
3. **The sun's way in the head**, as unit vector on the item's axes, for the strongest sun. The station's wings turn about their beam to face it; today `wingsRad` in the record says how they stand.
4. **The world's light over the terminator.** `item_light` takes the light on the place straight below, so a craft over the dark side near dusk gets none, and one over the light side near dusk too much. A mean over the cap that is seen from up there would do. The light of clouds and sea below counts in it.
5. **Light of its own.** Windows with lit rooms behind them, dock lamps, the ship's jet and its glow on the hull. Windows are plain dark glass until then. Hot coolers do shine: they give `kelvin`.
6. **Shadow on itself beyond 1 km**, and a sharp one near by: squares of 32 m and 1024 texels are 3 cm a texel, wider than a hand rail.
7. **Mirrored surroundings.** Film and bare metal mirror only the sun and an even sky; against black space they need the world below and the hull beside them.
8. **Things outside a star system's scene**, for a ship far from any world.
