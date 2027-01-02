"""확장팩 공룡의 소리를 계산으로 만든다: 파라의 울음과, 그 울음이 벽에 튕기는 소리.

    python3 expansion/sounds.py

numpy와 ffmpeg가 필요하다. 파라사우롤로푸스의 볏은 낮은 소리를 울려 크게 만드는 관이었을 것으로 본다.
그래서 뱃고동처럼 낮고 길게 만든다. 떨림, 바람 소리, 내려가는 음은 방귀처럼 들리므로 넣지 않는다.
"""
import subprocess
from pathlib import Path

import numpy as np

RATE = 44100
OUT = Path(__file__).parent.parent / 'public/assets/audio/sfx'
rng = np.random.default_rng(7)


def horn(seconds, notes, swell=.28, fall=.55, bright=1000, scoop=.06):
    """뱃고동. notes는 (높이 Hz, 세기)의 목록이고, 커질 때 밝아졌다가 작아지며 어두워진다."""
    t = np.arange(int(seconds * RATE)) / RATE
    up, down = np.clip(t / swell, 0, 1), np.clip((seconds - t) / fall, 0, 1)
    loud = (up * up * (3 - 2 * up)) * (down * down * (3 - 2 * down))
    # 살짝 아래에서 제 높이로 밀어 올린 뒤에는 흔들림 없이 버틴다.
    bend = 1 - scoop * np.exp(-t / (swell * .45))
    edge = bright * (.45 + .55 * loud)
    out = np.zeros_like(t)
    for hz, gain in notes:
        # 조금씩 어긋난 여러 목소리가 겹쳐야 크고 넓게 들린다.
        for off in (-.0035, -.0012, .0014, .0038):
            phase = 2 * np.pi * np.cumsum(hz * (1 + off) * bend) / RATE
            for n in range(1, int(2600 / hz)):
                f = hz * n
                tube = 1 + .7 / (1 + ((f - 260) / 120) ** 2) + 1.5 / (1 + ((f - 540) / 170) ** 2)
                out += gain * tube / n ** .6 / (1 + (f / edge) ** 4) ** .5 * np.sin(phase * n + rng.uniform(0, 2 * np.pi))
    return out * loud


def room(x, tail, wet=.5):
    """골짜기에서 울리는 꼬리. 높은 소리는 먼저 사라진다."""
    n, size = int(tail * RATE), x.size + int(tail * RATE)
    t = np.arange(n) / RATE
    dust = np.convolve(rng.normal(size=n), np.hanning(60) / 30, 'same')
    far = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(dust * np.exp(-t * 5 / tail) * np.clip(t / .03, 0, 1), size), size)
    return np.concatenate([x, np.zeros(n)]) + far / np.abs(far).max() * np.abs(x).max() * wet


def knock(seconds, tones):
    t = np.arange(int(seconds * RATE)) / RATE
    return sum(g * np.sin(2 * np.pi * f * t) * np.exp(-t * d) for f, g, d in tones) * np.clip(t / .002, 0, 1)


def save(name, x, peak, out=OUT):
    x = x / np.abs(x).max() * peak
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-',
                    '-b:a', '128k', str(out / f'{name}.mp3')], input=x.astype('float32').tobytes(), check=True)


# 낮은 음에 다섯째 음과 한 옥타브 위를 얹어 웅장하게 울린다.
CALL = [(87.3, 1), (130.8, .55), (174.6, .4)]


def main():
    # 기술 이름이 뜰 때 시작해, 입을 벌리는 0.85초쯤에 가장 크게 울린다.
    save('para_call', room(horn(2.3, CALL, swell=.8, fall=.7), 1.0), .85)
    # 잡기와 연속기에서 짧게 소리칠 때. 같은 소리를 조금 높고 짧게.
    save('para_shout', room(horn(.75, [(116.5, 1), (174.6, .5), (233.1, .35)], swell=.09, fall=.4, bright=1100), .5), .7)
    hit = knock(.6, [(98, 1, 8), (165, .8, 11), (392, .45, 16), (701, .25, 24)])
    far = horn(1.0, CALL, swell=.16, fall=.6, bright=650)
    bounce = np.zeros(int(1.2 * RATE))
    bounce[:hit.size] += hit
    at = int(.05 * RATE)
    bounce[at:at + far.size] += far / np.abs(far).max() * .6
    save('echo_wall', room(bounce, .7), .85)


if __name__ == '__main__':
    main()
