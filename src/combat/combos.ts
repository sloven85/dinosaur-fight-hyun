import type { HitParams, MoveScript, ScriptEvent, ScriptKey } from './moveScript';
import type { MoveData } from './types';

/**
 * 약(L)·강(H) 3단 연속기.
 *
 * 앞 공격이 막히지 않고 맞았을 때만 다음 단으로 이어진다. 첫 단은 원래 약·강공격이고,
 * 여기에는 둘째·셋째 단만 적는다. 판정은 짧은 전진 타격 하나씩, 그림은 있는 프레임을 골라 쓴다.
 */
export type ComboLook = 'stab' | 'claw' | 'kick' | 'sweep' | 'rise' | 'push' | 'dash' | 'slam' | 'spin' | 'rays' | 'burst';

interface ComboSpec {
  name: string;
  /** 맞는 순간 그릴 궤적 모양(연출 전용). */
  look: ComboLook;
  /** 판정이 켜지는 프레임(3프레임 유지). */
  start: number;
  frames: number;
  /** 전진 거리와 몸 앞끝에서의 도달 거리(px). */
  drive: number;
  reach: number;
  damage: number;
  push: number;
  stun: number;
  /** 준비 4장 · 접촉 · 뻗음 · 복귀 2장(12종 공통 프레임 번호). */
  poses: readonly number[];
  /** 준비 동안 고르게 넘길 그림(회전처럼 장수가 많을 때). */
  windup?: readonly number[];
  /** 접촉 그림에서 때리는 끝점(발 기준 아트 px). */
  tip: readonly [number, number];
  hit?: Partial<HitParams>;
  /** 기본 전진 대신 쓰는 이동 키. */
  keys?: ScriptKey[];
  events?: ScriptEvent[];
  passThrough?: boolean;
}

export const COMBO_ROUTES = ['LL', 'LH', 'HH', 'LLL', 'LLH', 'LHH', 'HHL', 'HHH'] as const;
export type ComboRoute = (typeof COMBO_ROUTES)[number];
export type ComboSet = Record<ComboRoute, MoveData>;

const range = (from: number) => Array.from({ length: 8 }, (_, i) => from + i);
const LIGHT = range(14), HEAVY = range(22), LUNGE = range(30), CLAW = range(52), SWIPE = range(60);
const slash = (f: number): ScriptEvent => ({ f, type: 'fx', fx: 'slash', x: 60, y: -190 });
const dust = (f: number, strength = 1): ScriptEvent => ({ f, type: 'fx', fx: 'dust', strength, x: 0, y: 0 });
const shake = (f: number, strength: number): ScriptEvent => ({ f, type: 'fx', fx: 'shake', strength });
const flash = (f: number): ScriptEvent => ({ f, type: 'fx', fx: 'flash', strength: 1.2 });

const specs: Record<string, Record<ComboRoute, ComboSpec>> = {
  velociraptor: {
    LL: { name: '파고들어 찌르기', look: 'stab', start: 5, frames: 27, drive: 70, reach: 100, damage: 5, push: 30, stun: 16, poses: LUNGE, tip: [52, -40] },
    LH: { name: '내려 긋기', look: 'claw', start: 7, frames: 34, drive: 60, reach: 100, damage: 8, push: 40, stun: 20, poses: CLAW, tip: [39, -44], events: [slash(7)] },
    HH: { name: '앞발 찌르기', look: 'stab', start: 7, frames: 36, drive: 90, reach: 110, damage: 7, push: 40, stun: 16, poses: LUNGE, tip: [52, -40] },
    LLL: { name: '할퀴고 빠지기', look: 'claw', start: 6, frames: 24, drive: 50, reach: 110, damage: 7, push: 120, stun: 14, poses: CLAW, tip: [39, -44],
      keys: [{ f: 0, x: 0 }, { f: 6, x: 50, ease: 'in' }, { f: 9, x: 50 }, { f: 20, x: -140, ease: 'out' }], events: [slash(6)] },
    LLH: { name: '낫발톱 걷어차기', look: 'kick', start: 9, frames: 42, drive: 60, reach: 130, damage: 11, push: 130, stun: 20, poses: HEAVY, tip: [63, -70], hit: { knockdown: 34 } },
    LHH: { name: '날아 걷어차기', look: 'rise', start: 11, frames: 52, drive: 130, reach: 130, damage: 13, push: 60, stun: 20, poses: HEAVY, tip: [63, -70],
      hit: { launch: { vx: 480, vy: -760 }, knockdown: 34 }, events: [slash(11), dust(1)] },
    HHL: { name: '뒤로 돌아 할퀴기', look: 'dash', start: 7, frames: 34, drive: 60, reach: 110, damage: 9, push: 50, stun: 18, poses: LIGHT, tip: [46, -21], passThrough: true,
      keys: [{ f: 0, x: 0, xo: 0 }, { f: 7, x: 60, xo: 0, ease: 'in' }, { f: 10, x: 60, xo: 0 }, { f: 21, x: 280, xo: 1, ease: 'out' }, { f: 22, face: -1 }],
      events: [slash(7), dust(12)] },
    HHH: { name: '두 발 내려찍기', look: 'slam', start: 24, frames: 70, drive: 200, reach: 130, damage: 18, push: 60, stun: 20, poses: HEAVY, windup: [22, 23, 23, 24, 24, 25], tip: [63, -70],
      keys: [{ f: 0, x: 0, y: 0 }, { f: 4, y: 0 }, { f: 15, x: 90, y: -300, ease: 'out' }, { f: 25, x: 200, y: -40, ease: 'in' }, { f: 28, y: 0 }],
      hit: { launch: { vx: 820, vy: -720 }, knockdown: 44 }, events: [dust(4), dust(28, 1.5), shake(26, 0.8)] },
  },
  ankylosaurus: {
    LL: { name: '머리 받기', look: 'stab', start: 6, frames: 30, drive: 60, reach: 80, damage: 5, push: 30, stun: 16, poses: [14, 15, 16, 16, 17, 17, 20, 21], tip: [82, -24] },
    LH: { name: '꼬리 올려치기', look: 'rise', start: 8, frames: 38, drive: 60, reach: 100, damage: 8, push: 40, stun: 21, poses: [22, 23, 26, 26, 25, 24, 28, 29], tip: [83, -98] },
    HH: { name: '되돌려치기', look: 'rise', start: 8, frames: 40, drive: 100, reach: 110, damage: 5, push: 40, stun: 17, poses: [26, 27, 26, 26, 25, 24, 28, 29], tip: [83, -98] },
    LLL: { name: '몸통 밀어내기', look: 'push', start: 6, frames: 25, drive: 50, reach: 90, damage: 7, push: 230, stun: 14, poses: LIGHT, tip: [81, -47], events: [dust(6)] },
    LLH: { name: '꼬리 휩쓸기', look: 'sweep', start: 10, frames: 46, drive: 50, reach: 120, damage: 11, push: 110, stun: 20, poses: HEAVY, tip: [90, -12], hit: { knockdown: 36 }, events: [dust(10)] },
    LHH: { name: '곤봉 내려찍기', look: 'slam', start: 12, frames: 56, drive: 50, reach: 120, damage: 12, push: 60, stun: 20, poses: [25, 25, 24, 24, 26, 27, 28, 29], tip: [90, -12],
      hit: { launch: { vx: 260, vy: -900 }, knockdown: 36 }, events: [dust(12, 1.4), shake(12, 0.6)] },
    HHL: { name: '꼬리로 띄우기', look: 'rise', start: 8, frames: 38, drive: 60, reach: 110, damage: 7, push: 40, stun: 18, poses: [26, 27, 26, 26, 25, 24, 28, 29], tip: [83, -98],
      hit: { launch: { vx: 180, vy: -1050 }, knockdown: 18 } },
    HHH: { name: '회전 곤봉', look: 'spin', start: 32, frames: 84, drive: 180, reach: 120, damage: 13, push: 60, stun: 20, poses: HEAVY,
      windup: [22, 24, 25, 26, 28, 22, 24, 25], tip: [90, -12],
      hit: { launch: { vx: 1050, vy: -760 }, knockdown: 48 }, events: [dust(10), dust(22), shake(32, 0.9)] },
  },
  dilophosaurus: {
    LL: { name: '물러나며 할퀴기', look: 'claw', start: 5, frames: 27, drive: 50, reach: 100, damage: 6, push: 40, stun: 16, poses: SWIPE, tip: [53, -47],
      keys: [{ f: 0, x: 0 }, { f: 5, x: 50, ease: 'in' }, { f: 14, x: 50 }, { f: 24, x: -60, ease: 'out' }] },
    LH: { name: '볏 들이밀기', look: 'stab', start: 7, frames: 34, drive: 70, reach: 100, damage: 8, push: 40, stun: 20, poses: LUNGE, tip: [50, -45] },
    HH: { name: '목 휘둘러치기', look: 'claw', start: 7, frames: 36, drive: 110, reach: 110, damage: 8, push: 40, stun: 16, poses: SWIPE, tip: [53, -47] },
    LLL: { name: '볏으로 밀어내기', look: 'push', start: 6, frames: 25, drive: 60, reach: 100, damage: 8, push: 200, stun: 14, poses: LUNGE, tip: [50, -45] },
    LLH: { name: '두 발톱 내리치기', look: 'claw', start: 9, frames: 42, drive: 60, reach: 110, damage: 12, push: 120, stun: 20, poses: CLAW, tip: [43, -44], hit: { knockdown: 34 }, events: [slash(9)] },
    LHH: { name: '뛰어올라 할퀴기', look: 'rise', start: 11, frames: 52, drive: 90, reach: 120, damage: 14, push: 60, stun: 20, poses: CLAW, tip: [43, -44],
      hit: { launch: { vx: 420, vy: -780 }, knockdown: 34 }, events: [slash(11), dust(1)] },
    HHL: { name: '번쩍 뒤로 빠지기', look: 'rays', start: 7, frames: 32, drive: 40, reach: 120, damage: 10, push: 170, stun: 20, poses: HEAVY, tip: [48, -72],
      keys: [{ f: 0, x: 0 }, { f: 7, x: 40, ease: 'in' }, { f: 10, x: 40 }, { f: 23, x: -170, ease: 'out' }], events: [flash(7), dust(12)] },
    HHH: { name: '번쩍 들이받기', look: 'burst', start: 24, frames: 66, drive: 230, reach: 120, damage: 21, push: 60, stun: 20, poses: LUNGE,
      windup: [53, 53, 54, 54, 26, 27, 31, 33], tip: [50, -45],
      keys: [{ f: 0, x: 0 }, { f: 8, x: -30, ease: 'out' }, { f: 17, x: -30 }, { f: 25, x: 230, ease: 'in' }],
      hit: { launch: { vx: 900, vy: -700 }, knockdown: 44 }, events: [flash(13), dust(18, 1.2), shake(24, 0.7)] },
  },
};

export const hasCombos = (id: string): boolean => id in specs;
export const isFinisher = (route: string | undefined): boolean => route?.length === 3;

/** 그림 정보. 이동·판정은 comboMoves가 만든 스크립트를 따른다. */
const arts = new Map<string, ComboSpec>(Object.entries(specs).flatMap(([id, set]) =>
  COMBO_ROUTES.map((route) => [`${id}_${route}`, set[route]] as const)));
export const comboArt = (moveId: string): Pick<ComboSpec, 'poses' | 'windup' | 'tip'> | undefined => arts.get(moveId);

/** 끝내기가 맞는 순간 더 멈추는 프레임. 멈춘 동안 누른 단추는 기억된다. */
export const finisherStop = (route: string | undefined): number =>
  route === 'HHH' ? 9 : route === 'LHH' ? 5 : isFinisher(route) ? 2 : 0;

export const comboLook = (moveId: string | undefined): ComboLook | undefined => arts.get(moveId ?? '')?.look;

/** front는 그림의 앞끝, body는 판정 상자의 기준이 되는 몸 앞끝(둘 다 중심에서 px). */
export function comboMoves(id: string, base: Record<'light' | 'heavy', MoveData>, front: number, body: number): ComboSet {
  const set = specs[id];
  return Object.fromEntries(COMBO_ROUTES.map((route): [ComboRoute, MoveData] => {
    const s = set[route];
    const kind = route.endsWith('L') ? 'light' : 'heavy';
    const script: MoveScript = {
      frames: s.frames,
      reach: s.reach,
      passThrough: s.passThrough,
      keys: s.keys ?? [{ f: 0, x: 0 }, { f: s.start, x: s.drive, ease: 'in' }],
      hits: [{
        from: s.start, to: s.start + 2,
        box: { x: -body, y: -420, w: front + s.reach, h: 420 },
        damage: s.damage, knockback: s.push, hitstun: s.stun, hitstop: 8, ...s.hit,
      }],
      events: s.events,
    };
    return [route, {
      ...base[kind], id: `${id}_${route}`, name: s.name, startupFrames: s.start, activeFrames: 3,
      recoveryFrames: s.frames - s.start - 3, damage: s.damage, knockback: s.push,
      hitstunFrames: s.stun, hitstopFrames: 8, hitboxes: [], script,
    }];
  })) as ComboSet;
}
