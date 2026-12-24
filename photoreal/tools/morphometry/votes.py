"""Galaxy Zoo 2 votes from embeddings: one Dirichlet-multinomial model per question.

For a galaxy with embedding x the vote shares of a question are Dirichlet(s(x) p(x)):
p = softmax(W x + b), s = exp(c x + d). The likelihood is that of the counts, so a galaxy
with few votes counts for less, and s says how far the shares of galaxies that look like
this one still differ. Input: embeddings and counts, never pixels."""

import numpy as np
import torch

TREE = {
    "t01": ("a01 smooth", "a02 features", "a03 artifact"),
    "t02": ("a04 edge-on", "a05 not edge-on"),
    "t03": ("a06 bar", "a07 no bar"),
    "t04": ("a08 spiral", "a09 no spiral"),
    "t05": ("a10 no bulge", "a11 just noticeable", "a12 obvious", "a13 dominant"),
    "t06": ("a14 odd", "a15 not odd"),
    "t07": ("a16 round", "a17 in between", "a18 cigar"),
    "t08": ("a19 ring", "a20 lens", "a21 disturbed", "a22 irregular", "a23 other", "a24 merger", "a38 dust lane"),
    "t09": ("a25 bulge rounded", "a26 bulge boxy", "a27 bulge none"),
    "t10": ("a28 tight", "a29 medium", "a30 loose"),
    "t11": ("a31 one arm", "a32 two arms", "a33 three arms", "a34 four arms", "a36 more arms", "a37 cannot tell"),
}


class Heads(torch.nn.Module):
    def __init__(self, dim, hidden=0):
        super().__init__()
        self.mean = torch.nn.Parameter(torch.zeros(dim), requires_grad=False)
        self.std = torch.nn.Parameter(torch.ones(dim), requires_grad=False)
        self.trunk = torch.nn.ModuleDict()
        self.p = torch.nn.ModuleDict()
        self.s = torch.nn.ModuleDict()
        for q, a in TREE.items():
            if hidden:
                self.trunk[q] = torch.nn.Sequential(torch.nn.Linear(dim, hidden), torch.nn.GELU())
            self.p[q] = torch.nn.Linear(hidden or dim, len(a))
            self.s[q] = torch.nn.Linear(hidden or dim, 1)
            if not hidden:
                torch.nn.init.zeros_(self.p[q].weight)
            torch.nn.init.zeros_(self.s[q].weight)
            torch.nn.init.constant_(self.s[q].bias, 1.5)

    def forward(self, x, q):
        x = (x - self.mean) / self.std
        if q in self.trunk:
            x = self.trunk[q](x)
        return self.p[q](x).softmax(-1), self.s[q](x)[:, 0].clamp(-2, 6).exp()


def nll(p, s, k):
    """Dirichlet-multinomial, constant terms of the counts dropped."""
    a = p * s[:, None] + 1e-6
    n = k.sum(1)
    A = a.sum(1)
    return -(torch.lgamma(A) - torch.lgamma(A + n) + (torch.lgamma(a + k) - torch.lgamma(a)).sum(1))


def train(x, counts, fit, stop, hidden=0, decay=1.0, epochs=60, lr=2e-3):
    """x (n, d) and {question: counts} -> model and its best stop-set loss per question."""
    torch.manual_seed(0)
    X = torch.from_numpy(np.asarray(x, dtype=np.float32))
    m = Heads(X.shape[1], hidden)
    m.mean.data = X[fit].mean(0)
    m.std.data = X[fit].std(0).clamp(min=1e-6)
    losses = {}
    for q in TREE:
        par = [p for n, p in m.named_parameters() if q in n.split(".")]
        opt = torch.optim.AdamW(par, lr=lr, weight_decay=decay)
        k = torch.from_numpy(counts[q].astype(np.float32))
        some = counts[q].sum(1) > 0
        idx, si = np.flatnonzero(fit & some), np.flatnonzero(stop & some)
        best, bad = (np.inf, None), 0
        for e in range(epochs):
            order = np.random.default_rng(e).permutation(idx)
            for g in opt.param_groups:
                g["lr"] = lr * 0.5 * (1 + np.cos(np.pi * e / epochs))
            for j in range(0, len(order), 512):
                b = order[j : j + 512]
                loss = nll(*m(X[b], q), k[b]).mean()
                opt.zero_grad()
                loss.backward()
                opt.step()
            with torch.no_grad():
                loss = nll(*m(X[si], q), k[si]).mean().item()
            if loss < best[0] - 1e-4:
                best, bad = (loss, [p.detach().clone() for p in par]), 0
            else:
                bad += 1
                if bad > 8:
                    break
        for p, b in zip(par, best[1]):
            p.data = b
        losses[q] = best[0]
    return m, losses


def predict(model, x):
    """{question: (mean shares, concentration)} as arrays."""
    with torch.inference_mode():
        x = torch.as_tensor(np.asarray(x, dtype=np.float32))
        return {q: tuple(v.numpy() for v in model(x, q)) for q in TREE}


def count_columns(columns):
    """{question: count columns in the order of TREE} for the table's long names."""
    return {
        q: [next(c for c in columns if c.startswith(q + "_") and f"_{a[:3]}_" in c and c.endswith("_count")) for a in A]
        for q, A in TREE.items()
    }


def score(pred, counts, use, seed=0, least=10):
    """One row per answer, on galaxies `use` with at least `least` votes on the question.

    `*_limit` is what a perfect knowledge of the shares would reach, given only the vote
    noise: shares drawn from the model, votes drawn from those shares."""
    import pandas as pd
    from scipy.stats import spearmanr

    rng = np.random.default_rng(seed)
    rows = []
    for q, A in TREE.items():
        k = counts[q]
        n = k.sum(1)
        g = use & (n >= least)
        if g.sum() < 30:
            continue
        p, s = pred[q]
        f = k[g] / n[g][:, None]
        d = np.stack([rng.dirichlet(np.maximum(a, 1e-3)) for a in p[g] * s[g][:, None]])
        v = np.stack([rng.multinomial(int(a), b / b.sum() * (1 - 1e-12)) for a, b in zip(n[g], d.astype(float))]) / n[g][:, None]
        for j, a in enumerate(A):
            y, yh = f[:, j], p[g][:, j]
            order = np.array_split(np.argsort(yh), 10)
            rows.append(
                dict(question=q, answer=a, n=int(g.sum()), mean=y.mean(), mean_pred=yh.mean(),
                     rank=spearmanr(yh, y)[0], rank_limit=spearmanr(d[:, j], v[:, j])[0],
                     mae=abs(y - yh).mean(), mae_limit=abs(d[:, j] - v[:, j]).mean(),
                     worst_decile=max((y[i].mean() - yh[i].mean() for i in order), key=abs),
                     sd=y.std(), sd_mean=yh.std(), sd_drawn=v[:, j].std(),
                     over_half=(y > 0.5).mean(), over_half_mean=(yh > 0.5).mean(), over_half_drawn=(v[:, j] > 0.5).mean(),
                     over_80=(y > 0.8).mean(), over_80_drawn=(v[:, j] > 0.8).mean())
            )
    return pd.DataFrame(rows)
