//! Birds from one record: genome -> body -> pose -> feathers. From photoreal/tools/objects/birds on cloud/birds 8f97d1fe; vectors, noise and threads are the builder's own.
#![allow(non_snake_case)]
pub use crate::body::m;
pub mod body; pub mod genome; pub mod grow; pub mod kinds; pub mod made; pub mod parts; pub mod pigment; pub mod plumage; pub mod pose; pub mod wing;
