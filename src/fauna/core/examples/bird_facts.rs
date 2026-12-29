//! Writes src/fauna/bird-kinds.ts: every kind of bird in numbers.
use fauna::bird::{kinds, made::{facts, HOWS}};
fn main() {
    println!("/**\n * Every kind of bird the builder knows, in its own order. Written by core/examples/bird_facts.rs: do not edit.\n * For swimming, standing, flying, gliding, running off and walking: loops in a second, height over the water or ground (m), and reach from there (m, with an eighth to spare).\n */\nexport interface BirdKind {{ id: string; kg: number; spanM: number; trunkM: number; web: number; hz: readonly number[]; liftM: readonly number[]; reachM: readonly number[] }}\nexport const BIRDS: readonly BirdKind[] = [");
    for (i, g) in kinds::all().iter().enumerate() { let f = facts(i); let n = |x: f32| format!("{}", (x as f64 * 1e4).round() / 1e4); let l = |k: usize| f[4 + k * HOWS..4 + (k + 1) * HOWS].iter().map(|x| n(*x)).collect::<Vec<_>>().join(", "); println!("  {{ id: '{}', kg: {}, spanM: {}, trunkM: {}, web: {}, hz: [{}], liftM: [{}], reachM: [{}] }},", g.name.replace('\'', "\\'"), n(f[0]), n(f[1]), n(f[2]), n(f[3]), l(0), l(1), l(2)); }
    println!("];");
}
