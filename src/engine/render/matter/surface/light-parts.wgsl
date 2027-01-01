// source: light adds up, so the same law with all but one source of light put out gives that part, and the parts give the whole
const LIGHT_PART = 0u;
const SUN_PART = 1u;
const SKY_PART = 2u;
const GROUND_PART = 3u;
const COLOUR_PART = 4u;
const TERRAIN_SHADE = 5u;
const THING_SHADE = 6u;
fn lightLeft(part: u32) -> f32 { return f32(LIGHT_PART == 0u || LIGHT_PART == part); }
var<private> terrainOpen: f32 = 1.0;
var<private> thingsOpen: f32 = 1.0;
// source: Lambert 1760, a white card square to the first sun sends back its light over pi
var<private> cardLight: vec3f;
