pub fn rows<T: Send>(cells: &mut [T], width: usize, apply: &(dyn Fn(usize, &mut [T]) + Sync)) {
    #[cfg(target_arch = "wasm32")]
    for (j, row) in cells.chunks_mut(width).enumerate() {
        apply(j, row);
    }
    #[cfg(not(target_arch = "wasm32"))]
    std::thread::scope(|scope| {
        let height = width.div_ceil(4);
        for (block, chunk) in cells.chunks_mut(height * width).enumerate() {
            scope.spawn(move || {
                for (j, row) in chunk.chunks_mut(width).enumerate() {
                    apply(block * height + j, row);
                }
            });
        }
    });
}
