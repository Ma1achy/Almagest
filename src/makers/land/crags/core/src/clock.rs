/// There is no clock where the page's workers run this.
pub struct Clock; impl Clock { pub fn now() -> Clock { Clock } pub fn elapsed(&self) -> Clock { Clock } pub fn as_secs_f32(&self) -> f32 { 0.0 } }
