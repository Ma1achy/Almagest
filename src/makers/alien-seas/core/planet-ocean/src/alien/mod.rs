pub mod afloat;
pub mod body;
pub mod brine;
pub mod daily;
pub mod fauna;
pub mod globe;
pub mod grow;
pub mod land;
pub mod life;
pub mod mesh;
pub mod plan;
pub mod reef;
pub mod seas;
pub mod stand;
pub mod swim;
pub mod world;

fn locked<T>(cache: &std::sync::Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    cache.lock().expect("no maker failed while holding the cache")
}
