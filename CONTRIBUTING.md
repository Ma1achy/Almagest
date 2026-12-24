# Contributing

The engine is in `src/`. Run these from here:

```sh
npm ci
npm run dev            # the engine in a browser
npm run typecheck
npm run test:unit
npm run validate:wgsl  # checks every shader
```

- One subject per branch, and commit messages that say what changed.
- Show a picture before and after for anything that changes what is drawn.
- Randomness comes only from the seeded generators in `src/core`, so that a seed always gives the same scene.
- Every number taken from a measurement or a paper names its source beside it.
