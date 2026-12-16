"""Musique originale de la vidéo promo, synthétisée (libre de droits).

120 BPM, Do majeur (C - G - Am - F), calée sur le montage :
montée 0-2,5 s, drop à 2,5 s (arrivée du téléphone), impacts sur les tampons
« 0 scroll » / « 0 pub », accord final à 17,2 s.
Usage : python3 musique.py sortie.wav
"""
import os
import sys
import numpy as np
from scipy.signal import butter, sosfilt
from scipy.io import wavfile

SR = 48000
S = float(os.environ.get('SCALE', '1'))      # accélération du montage
PUNCH = os.environ.get('PUNCH') == '1'        # version plus percutante
T = lambda x: x / S
DUREE = T(21.0)
N = int(SR * DUREE)
BPM = int(os.environ.get('BPM', '120'))
BEAT = 60 / BPM
T0 = T(2.5)         # premier temps du drop
FIN = T(17.2)       # début de l'outro
rng = np.random.default_rng(7)

L = np.zeros(N)
R = np.zeros(N)


def add(sig, t, gain=1.0, pan=0.0):
    i = int(t * SR)
    if i >= N:
        return
    sig = sig[: N - i] * gain
    L[i:i + len(sig)] += sig * np.sqrt((1 - pan) / 2) * 1.414
    R[i:i + len(sig)] += sig * np.sqrt((1 + pan) / 2) * 1.414


def filt(x, f, kind='low', order=2):
    sos = butter(order, f, btype=kind, fs=SR, output='sos')
    return sosfilt(sos, x)


def env(n, a=0.002, d=0.2):
    t = np.arange(n) / SR
    e = np.exp(-t / d)
    na = max(1, int(a * SR))
    e[:na] *= np.linspace(0, 1, na)
    return e


def saw(f, n, detune=0.0):
    t = np.arange(n) / SR
    ph = rng.random()
    return 2 * ((t * f * (1 + detune) + ph) % 1) - 1


def note(m):
    return 440 * 2 ** ((m - 69) / 12)


def kick():
    n = int(0.45 * SR)
    t = np.arange(n) / SR
    f = 45 + 110 * np.exp(-t / 0.035)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.16)
    s += 0.3 * filt(rng.standard_normal(n), 3000, 'high') * np.exp(-t / 0.004)
    return np.tanh((2.4 if PUNCH else 1.6) * s)


def clap():
    n = int(0.3 * SR)
    x = filt(rng.standard_normal(n), [900, 5000], 'band')
    e = env(n, 0.001, 0.09)
    for k in (0.008, 0.016):
        e[int(k * SR):] += 0.6 * env(n - int(k * SR), 0.001, 0.02)
    return x * e * 0.9


def hat(open_=False):
    n = int((0.25 if open_ else 0.06) * SR)
    x = filt(rng.standard_normal(n), 7000, 'high')
    return x * env(n, 0.001, 0.08 if open_ else 0.018)


def supersaw(freqs, dur, voices=5, spread=0.012):
    n = int(dur * SR)
    s = np.zeros(n)
    for f in freqs:
        for v in range(voices):
            s += saw(f, n, spread * (v - voices // 2) / (voices // 2))
    return s / (len(freqs) * voices)


# Progression : une mesure (2 s) par accord
ACCORDS = [
    (48, [60, 64, 67, 72]),   # C
    (43, [59, 62, 67, 71]),   # G
    (45, [60, 64, 69, 72]),   # Am
    (41, [60, 65, 69, 72]),   # F
]


def accord_a(t):
    k = int(np.floor((t - T0) / (4 * BEAT))) % 4
    return ACCORDS[k]


# --- Intro : nappe filtrée qui s'ouvre + montée de bruit + roulement
n = int(T0 * SR)
pad = supersaw([note(m) for m in ACCORDS[0][1]], T0, 7, 0.018)
cut = np.linspace(400, 4000, n) ** 1.0
pad_f = np.zeros(n)
blk = 1024
for i in range(0, n, blk):
    pad_f[i:i + blk] = filt(pad[max(0, i - 4096):i + blk], cut[i], 'low')[-len(pad[i:i + blk]):]
pad_f *= np.linspace(0.2, 1, n)
add(pad_f, 0, 1.1)
riser = filt(rng.standard_normal(n), 2000, 'high') * np.linspace(0, 1, n) ** 2
add(riser, 0, 0.4)
# roulement de clap qui accélère
t = T(1.5)
pas = 0.125
while t < T0 - 0.02:
    add(clap(), t, 0.25 + 0.5 * (t - T(1.5)) * S)
    t += pas
    pas = max(0.04, pas * 0.82)
# notes "pluck" sur le titre
for i, (tt, m) in enumerate([(T(0.15), 72), (T(0.5), 76), (T(0.85), 79)]):
    nn = int(0.4 * SR)
    p = filt(supersaw([note(m)], 0.4, 3, 0.006), 3500) * env(nn, 0.002, 0.12)
    add(p, tt, 0.6, (-0.3, 0.0, 0.3)[i])

# --- Impact du drop
nb = int(1.6 * SR)
tb = np.arange(nb) / SR
boom = np.sin(2 * np.pi * np.cumsum(35 + 60 * np.exp(-tb / 0.08)) / SR) * np.exp(-tb / 0.6)
crash = filt(rng.standard_normal(nb), 5000, 'high') * np.exp(-tb / 0.7)
add(boom, T0, 0.9)
add(crash, T0, 0.22)

# --- Groove principal
pump = np.ones(N)  # sidechain sur les nappes et la basse


def duck(t):
    i = int(t * SR)
    nn = int(0.3 * SR)
    seg = 1 - (0.88 if PUNCH else 0.75) * np.exp(-np.arange(nn) / SR / 0.07)
    j = min(N, i + nn)
    pump[i:j] = np.minimum(pump[i:j], seg[: j - i])


nappes = np.zeros(N)
basse = np.zeros(N)
b = 0
while True:
    t = T0 + b * BEAT
    if t >= FIN:
        break
    kick_on = not (T(12.9) <= t < T(13.4))   # petite respiration avant le vote
    if kick_on:
        add(kick(), t, 1.15 if PUNCH else 0.95)
        duck(t)
    if b % 2 == 1:
        add(clap(), t, 0.75 if PUNCH else 0.55, 0.1)
    add(hat(), t + BEAT / 2, 0.22, 0.35)
    if PUNCH:
        add(hat(), t + BEAT / 4, 0.1, -0.3)
        add(hat(), t + 3 * BEAT / 4, 0.1, 0.3)
    if b % 4 == 3:
        add(hat(True), t + BEAT / 2, 0.12, -0.35)
    # basse en croches sur les contretemps
    root, voic = accord_a(t)
    for k, off in enumerate((0.25, 0.5, 0.75)):
        nn = int(0.2 * SR)
        f = note(root + (12 if k == 1 else 0))
        bs = filt(saw(f, nn) + 0.5 * saw(f, nn, 0.004), 1300 if PUNCH else 900)
        if PUNCH:
            bs = np.tanh(2.5 * bs) * env(nn, 0.003, 0.12)
        i = int((t + off * BEAT) * SR)
        if i + nn < N:
            basse[i:i + nn] += bs
    # stabs d'accords syncopés
    for off in (0.0, 0.75) if b % 2 == 0 else (0.5,):
        nn = int(0.28 * SR)
        st = filt(supersaw([note(m) for m in voic], 0.28, 5, 0.012), 5000) * env(nn, 0.003, 0.14)
        i = int((t + off * BEAT) * SR)
        if i + nn < N:
            nappes[i:i + nn] += st
    b += 1

# nappe tenue continue sous le groove
t = T0
while t < FIN:
    _, voic = accord_a(t + 0.01)
    nn = int(4 * BEAT * SR)
    pd = filt(supersaw([note(m - 12) for m in voic], 4 * BEAT, 5, 0.02), 1800)
    i = int(t * SR)
    j = min(N, i + nn)
    nappes[i:j] += 0.35 * pd[: j - i] * np.minimum(1, np.arange(j - i) / (0.05 * SR))
    t += 4 * BEAT

g = np.where(np.arange(N) / SR < FIN, 1.0, 0.0)
add(basse * pump * g, 0, 0.55)
add(nappes * pump * g, 0, 0.5, 0)
add(nappes * pump * g, 0.012, 0.18, 0.6)   # léger élargissement stéréo

# --- Impacts des tampons « 0 scroll » / « 0 pub »
for ti in (T(10.92), T(11.42)):
    nb = int(0.8 * SR)
    tb = np.arange(nb) / SR
    hit = np.sin(2 * np.pi * np.cumsum(50 + 90 * np.exp(-tb / 0.03)) / SR) * np.exp(-tb / 0.25)
    hit += 0.4 * filt(rng.standard_normal(nb), 1500, 'high') * np.exp(-tb / 0.08)
    add(np.tanh(2 * hit), ti, 0.8)

# --- Swoosh des transitions d'écran
for ts in (T(5.85), T(13.25)):
    nb = int(0.5 * SR)
    sw = filt(rng.standard_normal(nb), [800, 6000], 'band') * np.sin(np.linspace(0, np.pi, nb)) ** 2
    add(sw, ts, 0.3, -0.4)
    add(sw, ts + 0.05, 0.3, 0.4)

# --- Outro : impact + accord final en Do majeur qui s'éteint
nb = int(1.5 * SR)
tb = np.arange(nb) / SR
add(np.sin(2 * np.pi * np.cumsum(38 + 70 * np.exp(-tb / 0.08)) / SR) * np.exp(-tb / 0.7), FIN, 0.85)
add(filt(rng.standard_normal(nb), 5000, 'high') * np.exp(-tb / 0.9), FIN, 0.2)
nf = N - int(FIN * SR)
fin = filt(supersaw([note(m) for m in [48, 60, 64, 67, 72, 76]], nf / SR, 7, 0.015), 3000)
fin *= np.exp(-np.arange(nf) / SR / 2.2) * np.minimum(1, np.arange(nf) / (0.01 * SR))
add(fin, FIN, 0.6)
for i, m in enumerate([84, 88, 91, 96]):          # petites cloches sur le logo
    nn = int(0.8 * SR)
    tt = np.arange(nn) / SR
    cl = (np.sin(2 * np.pi * note(m) * tt) + 0.3 * np.sin(2 * np.pi * note(m) * 2.01 * tt)) * np.exp(-tt / 0.3)
    add(cl, T(18.6) + i * 0.18, 0.18, (-0.4, -0.1, 0.1, 0.4)[i])

# fondu de sortie et normalisation
fade = np.ones(N)
k = int(1.2 * SR)
fade[-k:] = np.linspace(1, 0, k)
st = np.stack([L * fade, R * fade], 1)
st = np.tanh(st / np.max(np.abs(st)) * 1.3) * 0.89
wavfile.write(sys.argv[1] if len(sys.argv) > 1 else 'musique.wav', SR, (st * 32767).astype(np.int16))
