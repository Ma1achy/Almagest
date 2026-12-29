//! The old program's threads and clock, where there is one thread and no clock.
pub struct One; impl One { pub fn spawn<T>(&self, f: impl FnOnce() -> T) { f(); } }
pub fn scope<R>(f: impl FnOnce(&One) -> R) -> R { f(&One) }
#[derive(Clone, Copy)] pub struct Clock; impl Clock { pub fn elapsed(&self) -> std::time::Duration { std::time::Duration::ZERO } }
macro_rules! hush { ($($t:tt)*) => { { let _ = format!($($t)*); } } }
pub(crate) use hush;
