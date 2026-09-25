#!/usr/bin/env python3
"""
Civ colour palette: 21 civs + barbarians with maximal separation.

Distance = min(ΔE2000 normal, 1.35 × ΔE2000 under deuteranopia, 1.35 × ΔE2000 under
protanopia), so colour-blind separation counts without dominating. Candidates are
limited to colours that read on the dark map and differ from the main terrain tones.
Anchored maximin: each civ stays within R of a hand-picked identity colour (Romans
blue, Chinese red…) while coordinate ascent maximises the smallest pairwise distance.

Usage: python3 scripts/civ-palette.py [--radius=8] [--only=20,21] [--write]   (report; --write updates types.ts)

--only=ids re-optimises just those civs and keeps every other colour fixed (used when
Carthaginians and Sioux joined the roster, so existing civ colours did not move).
"""
import itertools
import re
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
TYPES = ROOT / 'src/game/types.ts'


def srgb_to_lin(c):
    c = np.asarray(c, dtype=float) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, 12.92 * c, 1.055 * c ** (1 / 2.4) - 0.055) * 255


def lab(rgb):
    lin = srgb_to_lin(rgb)
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = lin @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 216 / 24389, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    L = 116 * f[..., 1] - 16
    a = 500 * (f[..., 0] - f[..., 1])
    b = 200 * (f[..., 1] - f[..., 2])
    return np.stack([L, a, b], axis=-1)


# Machado et al. 2009, severity 1.0 (linear RGB)
DEUT = np.array([[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]])
PROT = np.array([[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]])


def simulate(rgb, mat):
    return lin_to_srgb(srgb_to_lin(rgb) @ mat.T)


def de2000(l1, l2):
    L1, a1, b1 = np.moveaxis(l1, -1, 0)
    L2, a2, b2 = np.moveaxis(l2, -1, 0)
    C1 = np.hypot(a1, b1)
    C2 = np.hypot(a2, b2)
    Cm = (C1 + C2) / 2
    G = 0.5 * (1 - np.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)))
    a1p, a2p = (1 + G) * a1, (1 + G) * a2
    C1p, C2p = np.hypot(a1p, b1), np.hypot(a2p, b2)
    h1p = np.degrees(np.arctan2(b1, a1p)) % 360
    h2p = np.degrees(np.arctan2(b2, a2p)) % 360
    dLp = L2 - L1
    dCp = C2p - C1p
    dh = h2p - h1p
    dh = np.where(C1p * C2p == 0, 0, np.where(dh > 180, dh - 360, np.where(dh < -180, dh + 360, dh)))
    dHp = 2 * np.sqrt(C1p * C2p) * np.sin(np.radians(dh / 2))
    Lpm = (L1 + L2) / 2
    Cpm = (C1p + C2p) / 2
    hs = h1p + h2p
    hpm = np.where(C1p * C2p == 0, hs, np.where(np.abs(h1p - h2p) > 180, np.where(hs < 360, (hs + 360) / 2, (hs - 360) / 2), hs / 2))
    T = 1 - 0.17 * np.cos(np.radians(hpm - 30)) + 0.24 * np.cos(np.radians(2 * hpm)) + 0.32 * np.cos(np.radians(3 * hpm + 6)) - 0.20 * np.cos(np.radians(4 * hpm - 63))
    dT = 30 * np.exp(-(((hpm - 275) / 25) ** 2))
    Rc = 2 * np.sqrt(Cpm ** 7 / (Cpm ** 7 + 25 ** 7))
    Sl = 1 + 0.015 * (Lpm - 50) ** 2 / np.sqrt(20 + (Lpm - 50) ** 2)
    Sc = 1 + 0.045 * Cpm
    Sh = 1 + 0.015 * Cpm * T
    Rt = -np.sin(np.radians(2 * dT)) * Rc
    return np.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh))


def hexs(rgb):
    return '#%02x%02x%02x' % tuple(int(round(v)) for v in rgb)


def parse_hex(h):
    h = h.lstrip('#')
    return [int(h[i:i + 2], 16) for i in (0, 2, 4)]


def load_current():
    src = TYPES.read_text()
    rows = re.findall(r"\{ id: (\d+), name: '([^']+)', adjective: '[^']*', leader: '[^']*', color: '(#[0-9a-fA-F]{6})', colorDark: '(#[0-9a-fA-F]{6})'[^}]*\}", src)
    return [(int(i), n, c, d) for i, n, c, d in rows]


# Hand-picked identity anchors (one hue family per civ); the optimiser may move each
# at most R from its anchor. Order = civ id.
ANCHORS = [
    '#4a90d9',  # Romans: sky blue
    '#e8c030',  # Egyptians: gold
    '#d83a32',  # Chinese: red
    '#40d0d8',  # Greeks: cyan
    '#3050c8',  # Americans: royal blue
    '#e87818',  # Aztecs: orange
    '#b87850',  # Babylonians: terracotta
    '#b0b8e0',  # English: periwinkle
    '#8858e0',  # French: violet
    '#7a7a7a',  # Germans: iron grey
    '#ffa878',  # Indians: saffron peach
    '#f060a8',  # Japanese: pink
    '#7a8a30',  # Mongols: steppe olive
    '#b040c8',  # Persians: royal purple
    '#eeeeee',  # Russians: white
    '#f0e840',  # Spanish: yellow
    '#98d838',  # Zulus: lime
    '#208878',  # Vikings: teal
    '#30a040',  # Celts: green
    '#8a5a3a',  # Barbarians: raider brown
    '#a02858',  # Carthaginians: Tyrian crimson
    '#c86838',  # Sioux: rust ochre
]

TERRAIN = ['#4f7f2c', '#9a8c46', '#d6c38a', '#1d3b6e', '#2f5a24', '#7b6a3c', '#9aa39a', '#4b5a3a', '#0a1220']


def pair_dist(rgb):
    """Pairwise colour-blind-aware distance matrix for an (n,3) sRGB array."""
    n = len(rgb)
    la = lab(rgb)
    ld = lab(simulate(rgb, DEUT))
    lp = lab(simulate(rgb, PROT))
    i, j = np.meshgrid(np.arange(n), np.arange(n), indexing='ij')
    dn = de2000(la[i], la[j])
    dd = de2000(ld[i], ld[j]) * 1.35
    dp = de2000(lp[i], lp[j]) * 1.35
    return np.minimum(dn, np.minimum(dd, dp)), dn


def main():
    cur = load_current()
    N = len(ANCHORS)
    if len(cur) != N:
        sys.exit(f'expected {N} civs, found {len(cur)}')
    only = next((a.split('=')[1] for a in sys.argv if a.startswith('--only=')), None)
    free = set(int(x) for x in only.split(',')) if only else set(range(N))
    steps = np.arange(0, 256, 12)
    cand = np.array(list(itertools.product(steps, steps, steps)), dtype=float)
    L = lab(cand)
    chroma = np.hypot(L[:, 1], L[:, 2])
    keep = (L[:, 0] >= 38) & (L[:, 0] <= 94) & ((chroma >= 20) | (L[:, 0] >= 86) | ((L[:, 0] >= 45) & (L[:, 0] <= 60)))
    terr = lab(np.array([parse_hex(t) for t in TERRAIN], dtype=float))
    dt = de2000(L[:, None, :], terr[None, :, :]).min(axis=1)
    keep &= dt >= 6
    cand = cand[keep]
    print(f'{len(cand)} candidates', file=sys.stderr)
    D, _ = pair_dist(cand)

    # Anchored maximin: each civ may move at most R (ΔE2000) from its current colour,
    # so the Romans stay blue and the Chinese stay red; within that, coordinate ascent
    # maximises the smallest colour-blind-aware distance between any two civs.
    R = float(next((a.split('=')[1] for a in sys.argv if a.startswith('--radius=')), 8))
    curl = lab(np.array([parse_hex(c) for c in ANCHORS], dtype=float))
    Lc = lab(cand)
    anchor = de2000(curl[:, None, :], Lc[None, :, :])  # (N, ncand)
    allowed = [np.where(anchor[i] <= R)[0] for i in range(N)]
    for i, a in enumerate(allowed):
        if not len(a):
            allowed[i] = np.array([int(np.argmin(anchor[i]))])
    # Fixed civs: the candidate nearest their current colour (candidates are a 12-step grid,
    # so a fixed civ is represented approximately while optimising, then written unchanged).
    curcols = lab(np.array([parse_hex(x[2]) for x in cur], dtype=float))
    for i in range(N):
        if i not in free:
            allowed[i] = np.array([int(np.argmin(de2000(curcols[i][None, :], Lc)))])
    rng = np.random.default_rng(7)

    def min_d(ch):
        sub = D[np.ix_(ch, ch)] + np.eye(len(ch)) * 1e9
        return sub.min()

    best_ch, best_s = None, -1.0
    for restart in range(24):
        ch = [int(a[np.argmin(anchor[i][a])]) if restart == 0 else int(rng.choice(a)) for i, a in enumerate(allowed)]
        s_cur = min_d(ch)
        for _ in range(60):
            moved = False
            for i in rng.permutation(N):
                others = [c for k, c in enumerate(ch) if k != i]
                md = D[np.ix_(allowed[i], others)].min(axis=1)
                # prefer max separation; tie-break toward the anchor
                score = md - 0.02 * anchor[i][allowed[i]]
                j = int(allowed[i][int(np.argmax(score))])
                if j != ch[i]:
                    trial = ch[:i] + [j] + ch[i + 1:]
                    ts = min_d(trial)
                    if ts >= s_cur - 1e-9:
                        ch, s_cur = trial, ts
                        moved = True
            if not moved:
                break
        if s_cur > best_s:
            best_ch, best_s = ch, s_cur
    assign = {i: (cand[best_ch[i]] if i in free else np.array(parse_hex(cur[i][2]), dtype=float)) for i in range(N)}

    new = np.array([assign[i] for i in range(N)])
    Dn, Dnormal = pair_dist(new)
    Do, Donormal = pair_dist(np.array([parse_hex(x[2]) for x in cur], dtype=float))
    np.fill_diagonal(Dn, 1e9)
    np.fill_diagonal(Dnormal, 1e9)
    np.fill_diagonal(Do, 1e9)
    np.fill_diagonal(Donormal, 1e9)
    print(f'old: min ΔE2000 {Donormal.min():.1f}  min CVD-aware {Do.min():.1f}')
    print(f'new: min ΔE2000 {Dnormal.min():.1f}  min CVD-aware {Dn.min():.1f}')
    names = [n for _, n, _, _ in cur]
    oi = np.unravel_index(np.argmin(Donormal), Donormal.shape)
    ni = np.unravel_index(np.argmin(Dn), Dn.shape)
    print(f'old closest: {names[oi[0]]} / {names[oi[1]]}; new closest (CVD-aware): {names[ni[0]]} / {names[ni[1]]}')
    for (i, n, old, _), rgb in zip(cur, new):
        dark = lin_to_srgb(srgb_to_lin(rgb) * 0.18)
        print(f"  {i:2d} {n:12s} {old} -> {hexs(rgb)}  dark {hexs(dark)}  (moved ΔE {de2000(lab(np.array(parse_hex(old), dtype=float)), lab(rgb)):.1f})")
    if '--write' in sys.argv:
        src = TYPES.read_text()
        for (i, n, old, olddark), rgb in zip(cur, new):
            if i not in free:
                continue
            dark = lin_to_srgb(srgb_to_lin(rgb) * 0.18)
            src = src.replace(f"name: '{n}', ", f"name: '{n}', ", 1)
            pat = re.compile(r"(\{ id: %d, name: '%s',[^}]*?color: ')(#[0-9a-fA-F]{6})(', colorDark: ')(#[0-9a-fA-F]{6})(')" % (i, re.escape(n)))
            src, k = pat.subn(lambda m: f"{m.group(1)}{hexs(rgb)}{m.group(3)}{hexs(dark)}{m.group(5)}", src, count=1)
            assert k == 1, n
        TYPES.write_text(src)
        print('types.ts updated', file=sys.stderr)


if __name__ == '__main__':
    main()
