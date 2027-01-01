import type { Fighter } from '../../combat/Fighter';
import { Ink } from './Ink';
import { PIXEL_ART_SCALE as S } from './PixelBackground';

/**
 * 원본 재생이 밋밋한 기술의 화면 동작. 준비 → 터짐 → 버팀 → 복귀가 한눈에 읽히게 한다.
 * 화면에만 쓴다 — 판정은 DuelMotion의 자세를 그대로 따른다.
 */
export interface Show {
  /** 시트의 프레임 번호(12종 공통 배열). */
  frame: number;
  /** 기울기(라디안). +는 앞으로 숙임, -는 앞발을 듦. */
  lean: number;
  /** 앞(+)·뒤(-)로 내민 거리(아트 px). */
  shift: number;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));

const shows: Record<string, (t: number) => Show> = {
  // 고개를 뒤로 크게 젖혔다가, 앞으로 내지르며 울부짖는다. 볏이 번쩍이는 동안 몸을 떤다.
  dilophosaurus_heavy(t) {
    if (t < 4) return { frame: 22, lean: 0, shift: 0 };
    if (t < 8) return { frame: 53, lean: mix(0, -0.1, (t - 3) / 5), shift: -2 };
    if (t < 14) return { frame: 53, lean: -0.16, shift: -5 };
    if (t < 30) return { frame: t % 8 < 4 ? 26 : 27, lean: 0.1, shift: 6 + (t % 4 < 2 ? 0 : 1) };
    if (t < 40) return { frame: 28, lean: mix(0.1, 0, (t - 30) / 10), shift: mix(6, 0, (t - 30) / 10) };
    return { frame: 29, lean: 0, shift: 0 };
  },
  // 웅크렸다가 앞발을 들고, 내려찍는 힘으로 골판을 쏜다. 쏜 뒤에는 뒤로 밀린다.
  stegosaurus_heavy(t) {
    if (t < 3) return { frame: 22, lean: 0, shift: 0 };
    if (t < 8) return { frame: 31, lean: 0.06, shift: 3 };
    if (t < 18) return { frame: t < 11 ? 24 : 33, lean: mix(0, -0.26, (t - 7) / 6), shift: mix(3, -4, (t - 7) / 6) };
    if (t < 29) return { frame: t < 24 ? 34 : 35, lean: mix(0.1, 0.03, (t - 18) / 11), shift: mix(-10, -6, (t - 18) / 11) };
    return { frame: t < 37 ? 28 : 29, lean: 0, shift: mix(-6, 0, (t - 29) / 11) };
  },
};

export function showFor(fighter: Fighter): Show | undefined {
  const attack = fighter.state === 'attack' ? fighter.attack : null;
  return attack ? shows[attack.move.id]?.(attack.frame) : undefined;
}

/** 볏이 번쩍이는 구간(프레임). */
const flare = new Ink(140, 120);
const CREST = { from: 14, to: 28 };

/** 딜로포 볏에서 부채꼴로 퍼지는 도트 빛. x·y는 볏 끝의 화면 좌표. */
export function drawCrestFlare(g: CanvasRenderingContext2D, fighter: Fighter, x: number, y: number): void {
  const attack = fighter.state === 'attack' ? fighter.attack : null;
  if (attack?.move.id !== 'dilophosaurus_heavy' || attack.frame < CREST.from || attack.frame >= CREST.to) return;
  const t = (attack.frame - CREST.from) / (CREST.to - CREST.from);
  flare.clear();
  for (let i = 0; i < 9; i++) {
    const angle = -Math.PI * (0.02 + 0.96 * i / 8), cos = Math.cos(angle), sin = Math.sin(angle);
    const from = 9 + t * 26, to = from + (i % 2 ? 15 : 24) * (1 - t * 0.6);
    flare.blade((k) => [cos * (from + (to - from) * k), sin * (from + (to - from) * k)], 9 * (1 - t * 0.5), 0, 1, [1, 2, 3]);
  }
  g.save();
  g.translate(Math.round(x / S) * S, Math.round(y / S) * S);
  g.scale(S * fighter.facing, S);
  flare.paint(g, ['#fffbd0', '#ffe04a', '#ff50b0'], Math.max(0, (t - 0.7) / 0.3));
  g.restore();
}
