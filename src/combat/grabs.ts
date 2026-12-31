import { ARENA_LEFT, ARENA_RIGHT } from '../core/constants';
import type { Fighter } from './Fighter';
import type { ScriptEvent, ScriptKey } from './moveScript';

/** 붙잡은 순간의 기술 프레임과 던지는 프레임. 붙잡고 있는 시간은 12종 모두 같다(0.5초). */
export const GRAB_CATCH = 8;
export const GRAB_THROW = 38;
export const GRAB_FRAMES = 69;

export interface GrabStyle {
  /** 기술표에 보이는 이름. */
  name: string;
  /** 머리 위로 넘겨 뒤로 던진다. 등 뒤에 자리가 없으면 앞으로 던진다. */
  over?: boolean;
  /** 붙잡은 뒤 바닥이나 몸에 쿵 부딪치는 때(붙잡은 뒤 틱)와 화면 흔들림 세기. 피해는 던질 때 한 번뿐이다. */
  thuds: ReadonlyArray<readonly [number, number]>;
}

export const GRABS: Record<string, GrabStyle> = {
  tyrannosaurus: { name: '물어 메치기', thuds: [[15, 0.8]] },
  spinosaurus: { name: '물고 내리찍기', thuds: [[16, 0.8]] },
  carnotaurus: { name: '물고 흔들기', thuds: [[11, 0.35], [19, 0.35]] },
  dilophosaurus: { name: '물고 끌어 던지기', thuds: [[7, 0.35]] },
  velociraptor: { name: '덮쳐서 걷어차기', thuds: [[7, 0.5], [18, 0.35]] },
  therizinosaurus: { name: '발톱으로 들어 던지기', thuds: [] },
  pteranodon: { name: '부리로 채 올리기', thuds: [] },
  triceratops: { name: '뿔로 떠서 넘기기', over: true, thuds: [] },
  pachycephalosaurus: { name: '머리로 떠서 넘기기', over: true, thuds: [] },
  ankylosaurus: { name: '꼬리로 눌러 튕기기', thuds: [[13, 0.8]] },
  stegosaurus: { name: '몸으로 눌러 튕기기', thuds: [[16, 0.8]] },
  brachiosaurus: { name: '목으로 내리찍기', thuds: [[16, 0.9]] },
};

/** 붙잡힌 쪽의 몸 위치. x는 두 몸 사이 거리의 배수(1 = 바로 앞, -1 = 바로 뒤). */
export function grabKeys(style: GrabStyle): ScriptKey[] {
  const at = (u: number, x: number, y: number): ScriptKey => ({ f: GRAB_CATCH + u, hold: { x, y } });
  return style.over
    ? [at(0, 1, 0), at(6, 0.9, -60), at(14, 0.3, -130), at(20, -0.4, -130), at(30, -1, -130)]
    : [at(0, 1, 0), at(20, 1, 0), at(30, 1, -130)];
}

export function grabEvents(style: GrabStyle, damage: number): ScriptEvent[] {
  return [
    ...style.thuds.flatMap(([u, strength]): ScriptEvent[] => [
      { f: GRAB_CATCH + u, type: 'fx', fx: 'shake', strength },
      { f: GRAB_CATCH + u, type: 'fx', fx: 'dust', strength },
    ]),
    { f: GRAB_THROW, type: 'throw', damage, vx: 510, vy: -440, knockdown: 20, ...(style.over && { behind: true }) },
  ];
}

/** 붙잡은 자리에서 등 뒤로 넘길 수 있는지. */
export function roomBehind(holder: Fighter, target: Fighter): boolean {
  const gap = holder.facing === 1 ? holder.x - ARENA_LEFT : ARENA_RIGHT - holder.x;
  return gap > holder.hurtFront + target.hurtFront * 0.72;
}
