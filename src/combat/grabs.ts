import { ARENA_LEFT, ARENA_RIGHT } from '../core/constants';
import type { Fighter } from './Fighter';
import type { ScriptEvent, ScriptKey } from './moveScript';

/** 붙잡은 순간의 기술 프레임과 던지는 프레임. 붙잡고 있는 시간은 벨로만 짧고 나머지는 같다(0.5초). */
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
  /** 던질 때 피해. */
  damage: number;
  /** 던지는 프레임(없으면 GRAB_THROW). 그림도 이 빠르기에 맞춘다. */
  throwAt?: number;
  /** 던지는 속도(px/초)와 누워 있는 시간(틱). */
  vx?: number;
  vy?: number;
  down?: number;
  /** 붙잡은 동안 따로 들어가는 피해 [붙잡은 뒤 틱, 피해]. */
  crush?: ReadonlyArray<readonly [number, number]>;
  /** 기본보다 더 멀리 닿는 거리(px). */
  reach?: number;
  /** 붙잡은 채 밀고 가는 거리(px)와, 던질 때 벽에 닿아 있으면 더하는 피해. */
  carry?: number;
  wall?: number;
  /** 일어나면서 어질어질하다. */
  daze?: boolean;
  /** 던진 뒤 뒤로 순간이동하는 거리(px). */
  blink?: number;
  /** 던져진 몸이 떨어질 때 땅이 흔들리는 세기. */
  quake?: number;
  /** 물보라를 일으키는 때(붙잡은 뒤 틱). */
  splash?: number;
  /** 넘어진 몸이 돌며 날아가지 않고, 등을 댄 채 바닥을 미끄러진다. */
  slide?: boolean;
}

export const throwFrame = (style: GrabStyle | undefined): number => style?.throwAt ?? GRAB_THROW;

export const GRABS: Record<string, GrabStyle> = {
  tyrannosaurus: { name: '물어 메치기', thuds: [[15, 0.8]], damage: 20 },
  spinosaurus: { name: '물고 내리찍기', thuds: [[16, 0.8]], damage: 8, crush: [[16, 6]], splash: 16 },
  carnotaurus: { name: '물고 흔들기', thuds: [[11, 0.35], [19, 0.35]], damage: 11, carry: 220, wall: 5 },
  dilophosaurus: { name: '물고 끌어 던지기', thuds: [[7, 0.35]], damage: 12, carry: -150, blink: 260 },
  velociraptor: { name: '덮쳐서 걷어차기', thuds: [[4, 0.5], [11, 0.35]], damage: 10, throwAt: 26 },
  therizinosaurus: { name: '발톱으로 들어 던지기', thuds: [], damage: 12, reach: 70 },
  pteranodon: { name: '부리로 채 올리기', thuds: [], damage: 13, vx: 200, vy: -980 },
  triceratops: { name: '뿔로 떠서 넘기기', over: true, thuds: [], damage: 13, vx: 860 },
  pachycephalosaurus: { name: '머리로 떠서 넘기기', over: true, thuds: [], damage: 10, daze: true },
  parasaurolophus: { name: '발라당 뒤집기', thuds: [[28, 0.9]], damage: 13, vx: 240, vy: -220, slide: true },
  ankylosaurus: { name: '꼬리로 눌러 튕기기', thuds: [[13, 0.8]], damage: 13, down: 46 },
  stegosaurus: { name: '몸으로 눌러 튕기기', thuds: [[16, 0.8]], damage: 3, crush: [[12, 3], [17, 3], [22, 3]] },
  brachiosaurus: { name: '목으로 내리찍기', thuds: [[16, 0.9]], damage: 12, quake: 1.3 },
};

/** 붙잡힌 쪽의 몸 위치. x는 두 몸 사이 거리의 배수(1 = 바로 앞, -1 = 바로 뒤). */
export function grabKeys(style: GrabStyle): ScriptKey[] {
  const at = (u: number, x: number, y: number): ScriptKey => ({ f: GRAB_CATCH + u, hold: { x, y } });
  const quick = (throwFrame(style) - GRAB_CATCH) / (GRAB_THROW - GRAB_CATCH);
  return style.over
    ? [at(0, 1, 0), at(6, 0.9, -60), at(14, 0.3, -130), at(20, -0.4, -130), at(30, -1, -130)]
    : [
      { ...at(0, 1, 0), x: 0 }, { ...at(20 * quick, 1, 0), x: (style.carry ?? 0) * 0.8, ease: 'inout' },
      { ...at(30 * quick, 1, -130), x: style.carry ?? 0, ease: 'out' },
    ];
}

export function grabEvents(style: GrabStyle): ScriptEvent[] {
  return [
    ...style.thuds.flatMap(([u, strength]): ScriptEvent[] => [
      { f: GRAB_CATCH + u, type: 'fx', fx: 'shake', strength },
      { f: GRAB_CATCH + u, type: 'fx', fx: 'dust', strength },
    ]),
    ...(style.crush ?? []).map(([u, damage]): ScriptEvent => ({ f: GRAB_CATCH + u, type: 'crush', damage })),
    ...(style.splash ? [{ f: GRAB_CATCH + style.splash, type: 'fx', fx: 'splash', strength: 1.4, x: 40, y: 0 } as const] : []),
    { f: throwFrame(style), type: 'throw', damage: style.damage, vx: style.vx ?? 510, vy: style.vy ?? -440, knockdown: style.down ?? 20,
      ...(style.over && { behind: true }), ...(style.wall && { wall: style.wall }), ...(style.daze && { daze: true }), ...(style.quake && { quake: style.quake }) },
    ...(style.blink ? [
      { f: throwFrame(style) + 5, type: 'fx', fx: 'flash', strength: 1 } as const,
      { f: throwFrame(style) + 5, type: 'blink', x: style.blink } as const,
    ] : []),
  ];
}

/** 붙잡은 자리에서 등 뒤로 넘길 수 있는지. */
export function roomBehind(holder: Fighter, target: Fighter): boolean {
  const gap = holder.facing === 1 ? holder.x - ARENA_LEFT : ARENA_RIGHT - holder.x;
  return gap > holder.hurtFront + target.hurtFront * 0.72;
}
