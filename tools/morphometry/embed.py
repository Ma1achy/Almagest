"""Embeddings of stamps by the owner's trained, frozen encoder, read only.

embed.py ENCODER LIST OUT [seconds] [device] [batch]
LIST: parquet with `id` and `path` (three planar bands g, r, i as FITS, or i, r, g as .f32).
OUT: chunk files of 1000 in list order; finished chunks are skipped, so stop and rerun freely.
Needs the Galaxy-JEPA environment. Input law and readout are the owner's: asinh q = 4, the
frozen pretrain_v2 mean and spread, mean over tokens after block 11."""

import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd
import torch
import yaml

LAYER = 10
CONFIG = Path(os.environ['MORPHOMETRY_MODEL'] + "/configs/pretrain_v2.yaml")


def pixels(path):
    path = str(path)
    if path.endswith(".f32"):
        return np.fromfile(path, "<f4").reshape(3, 256, 256)[::-1]
    if path.endswith(".npy"):
        return np.load(path)
    from galaxy_jepa.data.sources import load_fits_stamp

    return load_fits_stamp(Path(path))


def pipeline():
    cfg = yaml.safe_load(CONFIG.read_text())["normalisation"]
    assert cfg["corpus"] == "pretrain_v2" and cfg["stretch_q"] == 4.0
    mean, std = (np.array(cfg[k]).reshape(3, 1, 1) for k in ("mean", "std"))
    return lambda flux: ((np.arcsinh(4 * np.nan_to_num(np.asarray(flux, float))) / np.arcsinh(4.0) - mean) / std).astype(np.float32)


def load(path, device="cpu"):
    from galaxy_jepa.models.vit import load_frozen_encoder

    model = load_frozen_encoder(path).to(device)
    assert not any(p.requires_grad for p in model.parameters()) and not model.training
    return model


def embed(model, stack, device="cpu", batch=16):
    out = []
    with torch.inference_mode():
        for i in range(0, len(stack), batch):
            x = torch.from_numpy(np.stack(stack[i : i + batch])).to(device)
            out.append(model.layer_tokens(x)[LAYER].mean(1).float().cpu().numpy())
    return np.concatenate(out)


if __name__ == "__main__":
    enc, items, out = map(Path, sys.argv[1:4])
    seconds, device, batch = float(sys.argv[4]), sys.argv[5], int(sys.argv[6])
    start = time.time()
    out.mkdir(parents=True, exist_ok=True)
    d = pd.read_parquet(items)
    prep, model = pipeline(), load(enc, device)

    def one(p):
        try:
            a = pixels(p)
            return prep(a) if a.shape == (3, 256, 256) else None
        except (OSError, ValueError):
            return None

    done = 0
    for c in range(0, len(d), 1000):
        f = out / f"{c // 1000:05d}.npz"
        if f.exists():
            continue
        if time.time() - start > seconds:
            break
        part = d.iloc[c : c + 1000]
        with ThreadPoolExecutor(3) as pool:
            stack = list(pool.map(one, part.path))
        good = np.array([s is not None for s in stack])
        x = embed(model, [s for s in stack if s is not None], device, batch)
        with open(f.with_suffix(f".tmp{os.getpid()}"), "wb") as h:
            np.savez(h, ids=part.id.to_numpy(str)[good], x=x)
        f.with_suffix(f".tmp{os.getpid()}").rename(f)
        done += good.sum()
        print(f.name, int(good.sum()), f"{done / (time.time() - start):.1f} a second", flush=True)
    left = sum(not (out / f"{c // 1000:05d}.npz").exists() for c in range(0, len(d), 1000))
    print(json.dumps(dict(chunks_left=left, seconds=round(time.time() - start))))
