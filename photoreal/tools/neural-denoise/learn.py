"""Train, score and picture the volume denoiser on the sets data.mjs makes. One process, CPU, under 3 GB.

  python learn.py train NAME --set first [--steps 600] [--abstract 0.4] [--without CLASS] [--ids FILE] [--start NAME]
  python learn.py score NAME ... --set first       every test clip, beside the live hand filter; kept in scores/
  python learn.py cover --set first                the coverage table by transport condition, and the contact sheet

Networks and scores are kept under HOME/nets and HOME/scores; --again replaces one.
"""
from __future__ import annotations
import argparse
import json
import sys
import time
from collections import defaultdict
from pathlib import Path

import numpy as np
import torch

import abstract
import dataset as D

sys.path.insert(0, str(D.HOME.parent / "neural-denoise" / "src"))
from model import LayeredNeuralDenoiser  # noqa: E402

FLOW = ("tau", "c", "seen", "a", "shear")


class Denoiser(LayeredNeuralDenoiser):
    """The network with one repair: it was trained on clips where every layer was looked at in every frame, and pulls
    a layer towards this frame's empty reading when the live march skips it. Here such a layer reads as its history."""

    def step_frame(self, t_in, c_in, seen, a, shear, k, state):
        if state is not None and not bool(seen.all()):
            _, _, near_t, _, near_c, _, _, _ = self._reproject_2x2_both(*state, a)
            t_in, c_in = (torch.where(seen[..., None], x, y) for x, y in ((t_in, near_t), (c_in, near_c)))
        return super().step_frame(t_in, c_in, seen, a, shear, k, state)


def tensors(clip, last=100):
    """Tensors of a clip's last frames, at half precision to keep dozens in memory."""
    out = {n: torch.as_tensor(np.asarray(clip[n])[-last:]) for n in FLOW}
    gain = max(float(out["c"].max()) / 3e4, 1)              # a bright core would overflow
    out["c"] = out["c"] / gain
    out.update({n: out[n].clamp(max=6e4).half() for n in ("tau", "c", "shear")})
    return {**out, "gain": gain, "k": torch.as_tensor(np.asarray(clip["k"])).float(), "halves": torch.as_tensor(np.asarray(clip["halves"])[-2:]).float()}


def window(clip, r, size=64):
    """A random part of a clip, ending at its last frame. Clips longer than 40 frames are still ones: kept whole."""
    T, H, W = clip["tau"].shape[:3]
    y, x = (int(r.integers(n - size + 1)) for n in (H, W))
    frames = 34 if T <= 40 else T
    out = {n: clip[n][max(T - frames, 0):, y:y + size, x:x + size].clone() for n in FLOW}
    out.update({n: out[n].float() for n in ("tau", "c", "shear")})
    out["c"] *= clip["gain"]
    out["a"] -= torch.tensor([float(x), float(y)])
    return {**out, "halves": clip["halves"][:, :, y:y + size, x:x + size], "k": clip["k"]}


def run(net, c, detach=0):
    """Light [2,H,W,C] at the clip's last two frames."""
    n = c["tau"].shape[0]
    p = net.forward_clip(c["tau"], c["c"], c["seen"], c["a"], c["shear"], c["k"], resolve_indices=[n - 2, n - 1], detach_before=detach)
    return torch.stack([p[n - 2], p[n - 1]])[..., 1:]


def load(name):
    net = Denoiser(hidden=8)
    net.load_state_dict(torch.load(D.HOME / "nets" / f"{name}.pt")["net"])
    return net


def train(o):
    out = D.HOME / "nets" / f"{o.names[0]}.pt"
    if out.exists() and not o.again:
        raise SystemExit(f"{out} exists")
    set_dir = D.HOME / "sets" / o.set
    pool = D.split(D.ids(o.set), o.without)["train"] if o.abstract < 1 else []
    if o.ids:
        chosen = set(Path(o.ids).read_text().split())
        pool = [i for i in pool if i in chosen]
    if o.abstract < 1 and not pool:
        raise SystemExit("no training clips")
    r = np.random.default_rng(o.seed)
    torch.manual_seed(o.seed)
    net = load(o.start) if o.start else Denoiser(hidden=8)
    opt = torch.optim.Adam(net.parameters(), 3e-3)
    dull = torch.optim.lr_scheduler.CosineAnnealingLR(opt, o.steps, 2e-4)
    kept, usual, log, recent, t0 = {}, {}, [], [], time.time()
    for step in range(o.steps):
        name = f"abstract-{int(r.integers(o.scenes))}" if r.random() < o.abstract else pool[int(r.integers(len(pool)))]
        if name not in kept:
            kept[name] = tensors(abstract.clip(int(name[9:])) if name.startswith("abstract-") else D.captured(set_dir, name))
            if len(kept) > 90:
                kept.pop(next(iter(kept)))
        c = window(kept[name], r)
        p = run(net, c, c["tau"].shape[0] - 10)
        loss = D.loss(p[0], p[1], c["halves"][0, ..., 1:], c["halves"][1, ..., 1:])
        # Clips differ a hundredfold in how hard they are; none may drown the rest. The weight comes from earlier
        # visits, so it does not follow this target's noise.
        was = usual.get(name, max(float(loss.detach()), 0))
        usual[name] = .7 * was + .3 * max(float(loss.detach()), 0)
        if not torch.isfinite(loss):
            raise SystemExit(f"step {step}: {name} gives no finite loss")
        opt.zero_grad()
        (loss / (was + 20)).backward()
        torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
        opt.step()
        dull.step()
        recent.append(float(loss.detach()) / (was + 20))
        if step % 50 == 49:
            log.append((step + 1, round(float(np.mean(recent)), 4), round(time.time() - t0)))
            recent = []
            print(*log[-1], flush=True)
    out.parent.mkdir(exist_ok=True)
    torch.save({"net": net.state_dict(), "args": vars(o), "clips": pool, "log": log}, out)
    print("saved", out)


@torch.no_grad()
def score(o):
    """Display-level errors on the test galaxies, for the live hand filter and each named network."""
    set_dir, labels = D.HOME / "sets" / o.set, D.ids(o.set)
    nets, rows = {n: load(n) for n in o.names}, []
    parts = D.split(labels)
    for cid in parts["val"] + parts["test"] if o.split == "held" else parts[o.split]:
        clip = D.captured(set_dir, cid)
        q = D.conditions(clip)
        row = dict(id=cid, label=clip["label"], bins=D.bins(q, clip["label"]), hand=D.score(clip["hand"][-2:, ..., 1:], clip["halves"][-2:, ..., 1:]))
        c = {n: torch.as_tensor(clip[n]) for n in (*FLOW, "k", "halves")}
        for n, net in nets.items():
            row[n] = D.score(run(net, c).numpy(), clip["halves"][-2:, ..., 1:])
        rows.append(row)
        print(cid, clip["label"]["place"], clip["label"]["range"], *(f"{n} {row[n]['rms']:.2f}/{row[n]['flicker']:.2f}" for n in ("hand", *nets)), flush=True)
    out = D.HOME / "scores" / f"{o.set}-{o.split}-{'-'.join(o.names) or 'hand'}.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(rows))
    table(rows, ("hand", *nets))
    print("saved", out)


def table(rows, names):
    """Mean error and flicker, over all and by class."""
    line = lambda t, rs: print(f"{t:26s}{len(rs):4d}", *(f"{n} {np.mean([r[n]['rms'] for r in rs]):6.2f} {np.mean([r[n]['flicker'] for r in rs]):5.2f} |" for n in names))
    line("all", rows)
    for name, has in D.CLASSES.items():
        rs = [r for r in rows if has(r["label"])]
        if rs:
            line(name, rs)


def picture(light, med):
    return np.clip(110 + 60 * np.log(np.maximum(light, 1e-30) / med), 0, 255).astype(np.uint8)


def panels(clip):
    """One look at each layer; the live filter where there is one; the exact answer."""
    T = clip["tau"].shape[0]
    n = np.arange(T)[:, None, None, None]
    last = np.where(clip["seen"], n, -1).max(0)
    pick = lambda x: np.take_along_axis(x, np.maximum(last, 0)[None, ..., None], 0)[0]
    exact = clip["halves"][-1].mean(0)[..., 1:]
    med = np.maximum(np.median(exact, (0, 1)), exact.mean((0, 1)) * .05) + 1e-30
    out = [D.compose(pick(clip["tau"]), pick(clip["c"]), clip["k"])] + ([clip["hand"][-1, ..., 1:]] if "hand" in clip else []) + [exact]
    return np.concatenate([picture(x, med) for x in out], 1)


def cover(o):
    from PIL import Image, ImageDraw
    set_dir, labels = D.HOME / "sets" / o.set, D.ids(o.set)
    count, tiles, short = defaultdict(lambda: defaultdict(int)), [], {"light in front": "front", "light inside": "inside", "light behind": "behind"}
    made = [abstract.clip(900000 + i, want=w) for i, w in enumerate(abstract.WANT * 2)] if not o.plain else []
    def one(clip):
        clip = {n: (v.numpy() if isinstance(v, torch.Tensor) else v) for n, v in clip.items()}
        l, q = clip["label"], D.conditions(clip)
        b = D.bins(q, l)
        for name, bins in b.items():
            for x in bins:
                count[name][x] += 1
        for name in ("kind", "place", "range", "split", "lines"):
            if l.get(name):
                count["sample " + name][l[name]] += 1
        what = [f"{l.get('kind', 'abstract')}, {l.get('place', l.get('want'))}", f"{l['range']}, {l['motion']}  k {' '.join(f'{v:.2g}' for v in q['k'])}",
                f"tau {q['depth']:.2g}: " + ", ".join(short.get(x, x) for x in b["light and dust"])]
        tiles.append((what, panels(clip)))
    for cid in labels:
        one(D.captured(set_dir, cid))
    real = len(tiles)
    for clip in made:
        one(clip)
    out = D.HOME / "sheets"
    out.mkdir(exist_ok=True)
    for name, part, cols in ((o.set, tiles[:real], 4), ("abstract", tiles[real:], 5)):
        if not part:
            continue
        w, h = max(236, *(p.shape[1] for _, p in part)) + 6, max(p.shape[0] for _, p in part) + 40
        im = Image.new("RGB", (cols * w, -(-len(part) // cols) * h), (18, 18, 18))
        d = ImageDraw.Draw(im)
        for i, (what, p) in enumerate(part):
            x, y = i % cols * w, i // cols * h
            for j, t in enumerate(what):
                d.text((x + 2, y + 1 + 12 * j), t[:int(w / 6)], fill=(225, 225, 225))
            im.paste(Image.fromarray(p), (x, y + 38))
        im.save(out / f"{name}.png")
        print("saved", out / f"{name}.png")
    for name, c in count.items():
        print(f"{name}: " + ", ".join(f"{b} {n}" for b, n in sorted(c.items(), key=lambda t: -t[1])))
    (out / f"{o.set}-coverage.json").write_text(json.dumps(count))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("do", choices=("train", "score", "cover"))
    p.add_argument("names", nargs="*")
    p.add_argument("--set", default="first")
    p.add_argument("--steps", type=int, default=600)
    p.add_argument("--abstract", type=float, default=.4, help="share of abstract scenes")
    p.add_argument("--scenes", type=int, default=80, help="how many abstract scenes")
    p.add_argument("--without", choices=list(D.CLASSES))
    p.add_argument("--ids", help="file naming the training clips to use")
    p.add_argument("--start", help="network to train on from")
    p.add_argument("--split", default="test", help="train, val, test, or held for val and test together")
    p.add_argument("--seed", type=int, default=1)
    p.add_argument("--plain", action="store_true", help="cover: leave out the abstract scenes")
    p.add_argument("--again", action="store_true")
    o = p.parse_args()
    torch.set_num_threads(4)
    {"train": train, "score": score, "cover": cover}[o.do](o)
