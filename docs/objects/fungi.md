# Fungi and small green in the engine

Places `f-…` (fungi, `cloud/fungi`): `f-agaric`, `f-shelf`, `f-tuft`, `f-found`, `f-slime`, `f-lichens`, `f-near-<kind>` for 14 kinds; imagined: `f-vaults`, `f-alien-<kind>` for 5. Places `m-…` (`cloud/small-green`): `m-boulder`, `m-pool`, `m-band`, `m-desert`, `m-snow`.

- **Old code, whole:** `src/makers/flora/fungi` and `src/makers/flora/small-green` (Rust, as wasm). Both build the whole scene of a picture: bodies, moss, leaves, twigs, trees. `door.rs`, one for both, hands it to the engine in parts of at most 60,000 triangles, each at four levels; the last is the maker's own mesh.
- **Light:** `src/kinds/fungi/fungi.wgsl` has the old tracer's laws of pigment, wetness, shine and fine relief. How much sky a place sees comes from the old rays through the scene.
- **Not the same:** light does not wander inside flesh; a thin body lets light through by its thickness instead, and a thick one not at all. A drop of water does not bend what is behind it. The spore cloud, and the pictures in ultraviolet, near infrared and heat, are not there.
- **Cost:** a scene takes about 45 s in one worker and up to some gigabytes of memory. So one worker does all of it (`Job.alone`). The page only asks for camera and soil.
- **Same numbers:** `tests/unit/kinds/fungi.test.ts` holds counts and camera to the same Rust run outside the browser.
