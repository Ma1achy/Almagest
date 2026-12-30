#[path = "fauna/afloat.rs"] pub mod afloat;
#[path = "fauna/body.rs"] pub mod body;
pub mod brine;
#[path = "fauna/daily.rs"] pub mod daily;
pub mod fauna;
pub mod globe;
#[path = "growth/grow.rs"] pub mod grow;
pub mod land;
#[path = "growth/life.rs"] pub mod life;
pub mod mesh;
pub mod plan;
#[path = "growth/reef.rs"] pub mod reef;
pub mod seas;
#[path = "growth/stand.rs"] pub mod stand;
#[path = "fauna/swim.rs"] pub mod swim;
#[path = "fauna/ways.rs"] pub mod ways;
pub mod world;

fn locked<T>(cache: &std::sync::Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    cache.lock().expect("no maker failed while holding the cache")
}
