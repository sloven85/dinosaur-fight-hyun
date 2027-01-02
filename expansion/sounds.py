"""확장팩 공룡의 소리를 계산으로 만든다: 파라의 울음과, 그 울음이 벽에 튕기는 소리.

    python3 expansion/sounds.py

numpy와 ffmpeg가 필요하다. 파라사우롤로푸스의 볏은 낮은 소리를 울려 크게 만드는 관이었을 것으로 본다.
휴대전화 스피커에서도 들리도록 낮은 기본음 위에 배음을 얹고 관의 울림(공명)을 준다.
"""
import subprocess
from pathlib import Path

import numpy as np

RATE = 44100
OUT = Path(__file__).parent.parent / 'public/assets/audio/sfx'
rng = np.random.default_rng(7)


def call(seconds, pitch):
    """pitch는 (때 0~1, 높이 Hz)의 목록."""
    t = np.arange(int(seconds * RATE)) / RATE
    k = t / seconds
    hz = np.interp(k, *zip(*pitch)) * (1 + .012 * np.sin(2 * np.pi * 5.5 * t) * np.clip(k * 3, 0, 1))
    phase = 2 * np.pi * np.cumsum(hz) / RATE
    out = np.zeros_like(t)
    for n in range(1, 26):
        f = hz * n
        # 관이 잘 울리는 높이 셋.
        ring = sum(g / (1 + ((f - c) / w) ** 2) for c, w, g in ((250, 90, 1.0), (560, 130, .75), (1150, 260, .4)))
        out += np.sin(phase * n + n * n * .7) * (ring + .05) / n ** .35
    breath = np.convolve(rng.normal(size=t.size), np.ones(24) / 24, 'same')
    out = np.tanh(out * .9) + breath * .25
    return out * np.clip(t / .07, 0, 1) * np.clip((seconds - t) / (seconds * .35), 0, 1) ** 1.4


def room(x, tail):
    """넓은 곳에서 울리는 꼬리."""
    n = int(tail * RATE)
    wet = rng.normal(size=n) * np.exp(-np.arange(n) / RATE * 6 / tail)
    wet = np.convolve(wet, np.ones(10) / 10, 'same')
    size = x.size + n
    far = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(wet, size), size)
    return np.concatenate([x, np.zeros(n)]) + far / np.abs(far).max() * np.abs(x).max() * .35


def knock(seconds, tones):
    t = np.arange(int(seconds * RATE)) / RATE
    return sum(g * np.sin(2 * np.pi * f * t) * np.exp(-t * d) for f, g, d in tones) * np.clip(t / .002, 0, 1)


def save(name, x, peak):
    x = x / np.abs(x).max() * peak
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-',
                    '-b:a', '128k', str(OUT / f'{name}.mp3')], input=x.astype('float32').tobytes(), check=True)


save('para_call', room(call(1.25, [(0, 92), (.18, 138), (.6, 146), (1, 104)]), .5), .6)
bounce = np.zeros(int(1.0 * RATE))
hit = knock(.5, [(165, 1, 11), (392, .6, 16), (701, .35, 24), (1180, .2, 34)])
far = call(.75, [(0, 150), (1, 118)])
bounce[:hit.size] += hit
bounce[int(.05 * RATE):int(.05 * RATE) + far.size] += far * .45
save('echo_wall', room(bounce, .4), .85)
