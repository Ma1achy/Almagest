use std::future::{poll_fn, Future};
use std::pin::{pin, Pin};
use std::task::{Context, Poll, Waker};

pub fn advance<T>(work: Pin<&mut (impl Future<Output = T> + ?Sized)>) -> Poll<T> {
    work.poll(&mut Context::from_waker(Waker::noop()))
}

pub fn finish<T>(work: impl Future<Output = T>) -> T {
    let mut work = pin!(work);
    loop {
        if let Poll::Ready(value) = advance(work.as_mut()) {
            return value;
        }
    }
}

pub async fn pause() {
    let mut paused = false;
    poll_fn(|context| {
        if std::mem::replace(&mut paused, true) {
            Poll::Ready(())
        } else {
            context.waker().wake_by_ref();
            Poll::Pending
        }
    }).await
}

pub async fn rows(count: usize, batch: usize, mut row: impl FnMut(usize)) {
    for start in (0..count).step_by(batch) {
        (start..(start + batch).min(count)).for_each(&mut row);
        pause().await;
    }
}

pub async fn collect<T>(count: usize, batch: usize, mut value: impl FnMut(usize) -> T) -> Vec<T> {
    let mut out = Vec::with_capacity(count);
    for start in (0..count).step_by(batch) {
        out.extend((start..(start + batch).min(count)).map(&mut value));
        pause().await;
    }
    out
}
