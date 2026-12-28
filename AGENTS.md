# Working on Almagest

A rule marked (checked) fails `npm run rules` or `npm run promises`. The rest need your judgement.
The general rules are adapted from Lauren Tan's talk "All Code Is Slop (Except Mine)".

## Order of preference

1. Design the code so the mistake is hard to make.
2. Add a check that always gives the same answer: types, lint, a test.
3. Verify the running result.
4. Write a rule here, only where judgement is needed.
5. Leave it to a person's review.

## Fixing

- Mend the cause. No timer, special case or fallback that hides a fault.
- A rule, a correction or a bad habit seen once becomes a check in the same change: a rule in `tools/checks/rules.mjs`, a type, a lint rule or a test, with a planted fault that proves it bites. Only what no tool can judge stays as words here, and says so.
- Do not copy a workaround you find in the code. Point it out.
- A new check lists the places that break it today and fails new ones, as `tools/checks/slop/promises.mjs` and `tools/checks/rules.mjs` do. The list only shrinks. Never weaken a check to pass it.
- A check's message says what to do instead.
- Tell the plan before a large change.

## Failures

- What can fail returns `Result<T, E>` (`src/core/result.ts`), E a union of named kinds with their facts (checked). The caller deals with every kind; end the `switch` with `unhandled` so that a new kind does not compile.
- Dealing with it is one of four: pass it on with what you were doing; put it right; try again as `Setbacks` does, and tell; show it where the thing would be. A console line, an empty list, a zero or an early return is none of them (dropped and logged-only failures are checked).
- Throw for a bug of our own alone, with `broken` (checked). It is caught once, at the edge of the page or the worker, and reported by name.
- What others throw (fetch, JSON, storage, the graphics device) goes through `attempt` or `attemptAsync` at its edge.
- Not there is not failed: `undefined` only where nothing being there is usual.
- Rust: `Result` and `?`. No `unwrap` or `panic!` outside tests; `expect` only with the reason why it always holds (checked).

## One world

- LODs all the way down, and everything exists all the time.
- The web of galaxies, a galaxy, its stars, their systems, worlds, ground and things are one tree. What is drawn of each follows from its size on the picture, by one rule and one budget. As many are open at once as that asks for.
- Nothing is swapped in or out: no current galaxy, system or scene that another replaces, no part of the world left out because the eye is elsewhere, no fade from one scene to another.
- What opens grows out of the place and light of what stood for it. What is not made yet leaves that standing.
- The eye has a frame near it so that numbers stay exact. Nobody sees it change.
- A field that holds "the" galaxy, system or planet is a fault. The old renderer still has some; nothing new may depend on them.

## Where code goes

Each folder imports only from those above it.

| Folder | Holds |
|---|---|
| `src/core` | maths, seeds, frames, units, colour |
| `src/generated` | written by tools, never by hand |
| `src/universe` | catalogue, census, systems, orbits |
| `src/makers/<name>` | grows shapes and records, draws nothing |
| `src/engine` | hosts for surface, volume, points and light; gpu, camera, film |
| `src/kinds/<name>` | one kind of thing, its TypeScript and shaders together |
| `src/session` | the visit; `journey`, `names`, `search`, `guide`, `observe` stand beside it |
| `src/ui`, `src/app` | the page |

A path is isolation and context. It tells what a file does before anyone opens it.

- The deepest folder does one thing. One level up stands what belongs together, and so on to the top.
- Files side by side are related. What only one other folder uses stands in that folder.
- One idea has one folder name, and one folder name means one idea.
- A dozen loose files at most. Three files with the same first word get a folder. Cut by subject, never by number.
- A name says what is inside: not where it came from, when it was made or who asked for it.
- What would be true in an empty universe is physics and stands in `core/physics`. How a thing is made from laws stands in `makers`, how it looks in the engine's renderer or its kind, what somebody chooses in `journey`, `session` or `ui`.
- A law, a calculation, a constant or a helper is written once, in the lowest folder all its users may import, and shared. Before writing one, search the tree for it under other names, in TypeScript, WGSL, Rust and Python. Of two versions the most exact stays, the callers move and the other goes.

- `core` imports nothing higher (checked). Kinds do not import each other (checked). Only the page imports the interface or keeps things in the browser (checked).
- Randomness comes from a seeded stream (checked). Time is an input (checked).
- One file holds one idea: one class, one function with its helpers, one table, one kernel. There is no limit on length. Ask what the file does and what in it has a purpose of its own; take that out, with a name that says it. If you need "and" to say what a file does, it is two.
- When you change a file that does many things, first take out the part you are changing. Do not cut a file only to make it shorter.
- A kernel holds only what its own pixels need. What no pixel of a tile uses does not stand in the kernel that draws the tile.
- Joining things for speed needs a measurement on the chip, named beside it.
- Put new code in the folder it fits. Ask before adding a folder. No README to explain one.
- A move is a commit of its own and changes no behaviour. After it run `tools/checks/bindings/check.mjs` and every check below. Keep no old copy beside the new one.
- A suffix is a promise about the file, one suffix to a file (checked). `.gpu` talks to the graphics device and `.worker` is started as a worker, and no other file does either; `.gen` is written by the tool its first line names; `.dev` is a tool on the published page, loaded only by `import()` when asked for, or by another tool; `.twin` is the processor's side of a shader's law that the running page needs, written by `tools/build/twin.mjs`; `.hot` runs every frame and its functions not named `make...` allocate nothing, added only after profiling.

## Joining

- `main` is the one trunk. Start every branch from today's `main`, and only from there.
- A branch holds one change, lives a day or two and joins when its checks pass. Bring `main` into it before you ask for that.
- What is not finished joins switched off or stays small; it does not wait on a branch of its own. A second part starts from `main` after the first has joined.
- Delete a branch once it has joined or been given up.
- Moves and splits of files join first and alone, with nothing else changing those files.
- `main` does not publish. A release is a tag `v*` on a commit of `main` that has been looked at on a real graphics chip.

## Names and units

- The length of a name follows its reach. `i`, `x`, `p` within a few lines; plain words within a function (`totalWeight`); descriptive names across files (`distanceToCameraM`).
- One idea has one name, in TypeScript and in WGSL.
- Symbols from physics stay inside a formula with a `// source:` comment.
- Drop words that add nothing. Split a dense line whose short names hide what happens.
- Use unit types on values that cross module boundaries. Convert only through named functions. Keep unit suffixes in WGSL and in local names where units could be confused.
- Rename old code only in the part you are moving or changing, in a commit of its own. First search the name as text: shaders, tests and tools find code by name.

## Comments

None but these (checked): the source of a number, formula or table, credit, and comments the code depends on: `// #import`, `// #place`, `// #wraps`, `// #instead`, `/*legacy: ... */`, and text a test or tool searches for. Look for those uses before removing a comment. Do not move removed comments into Markdown. Write no documentation that was not asked for.

## Before saying it is done

```sh
npm run typecheck
npm run validate:wgsl
npm run test:unit
npm run promises
npm run rules
```

- Run the checks that apply, and say which could not run.
- For a change that can be seen, compare before and after at the same seed, view and time. A passing test does not prove the picture.
- Open a browser or a graphics device only through `tools/cli/gpu-safe`.
- Nothing merges without review until the checks have proved that they catch problems.
- Run `node tools/cli/almagest.mjs help --json` for verbs, units, examples and devices.
- Use `npm run almagest -- look two-suns --on soft --view patches --out a.png` for a software picture.
- Use `open --on twin`, pass `--session NAME` to each command, then `close NAME` for a visit without graphics.
