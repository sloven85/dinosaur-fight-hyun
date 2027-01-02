import type { HitParams, MoveScript, ScriptEvent, ScriptKey } from './moveScript';
import type { MoveData } from './types';

/**
 * 약(L)·강(H) 3단 연속기. 어떤 차례로 눌러도 세 번째까지 기술이 나가도록 여덟 가지를 모두 채웠다.
 *
 * 앞 공격이 막히지 않고 맞았을 때만 다음 단으로 이어진다. 첫 단은 원래 약·강공격이고,
 * 여기에는 둘째·셋째 단만 적는다. 피해는 ROUTE_DAMAGE 하나로 정한다. 판정은 짧은 전진 타격 하나씩, 그림은 있는 프레임을 골라 쓴다.
 */
export type ComboLook = 'stab' | 'claw' | 'kick' | 'sweep' | 'rise' | 'push' | 'dash' | 'slam' | 'spin' | 'rays' | 'burst' | 'bite' | 'chop' | 'dive' | 'ward' | 'cross' | 'swipe' | 'gust';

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
  push: number;
  stun: number;
  /** 준비 4장 · 접촉 · 뻗음 · 복귀 2장(12종 공통 프레임 번호). */
  poses: readonly number[];
  /** 준비 동안 고르게 넘길 그림(회전처럼 장수가 많을 때). */
  windup?: readonly number[];
  /** 접촉 그림에서 때리는 끝점(발 기준 아트 px). */
  tip: readonly [number, number];
  hit?: Partial<HitParams>;
  /** 두 번 때리는 기술의 첫 타(쿵-쿵, 콕-콕, 물고-던지기). 적지 않은 그림은 본타와 같다. */
  lead?: { f: number } & Partial<Pick<ComboSpec, 'look' | 'poses' | 'tip'>>;
  /** 기본 전진 대신 쓰는 이동 키. */
  keys?: ScriptKey[];
  events?: ScriptEvent[];
  passThrough?: boolean;
}

export const COMBO_ROUTES = ['LL', 'LH', 'HL', 'HH', 'LLL', 'LLH', 'LHL', 'LHH', 'HLL', 'HLH', 'HHL', 'HHH'] as const;
export type ComboRoute = (typeof COMBO_ROUTES)[number];
export type ComboSet = Record<ComboRoute, MoveData>;

const range = (from: number) => Array.from({ length: 8 }, (_, i) => from + i);
const LIGHT = range(14), HEAVY = range(22), LUNGE = range(30), CLAW = range(52), SWIPE = range(60);
const slash = (f: number): ScriptEvent => ({ f, type: 'fx', fx: 'slash', x: 60, y: -190 });
const dust = (f: number, strength = 1): ScriptEvent => ({ f, type: 'fx', fx: 'dust', strength, x: 0, y: 0 });
const shake = (f: number, strength: number): ScriptEvent => ({ f, type: 'fx', fx: 'shake', strength });
/** 입에서 퍼져 나가는 소리 물결(맞지 않는 그림). */
const roar = (f: number): ScriptEvent => ({ f, type: 'projectile', harmless: true, x: -20, y: -290, vx: 900, life: 0.32, w: 90, h: 170, sprite: 'assets/effects/trex_shockwave.png',
  grow: 1.6, fade: true, noTrail: true, spin: 0, damage: 0, knockback: 0, hitstun: 0, hitstop: 0 });
const flash = (f: number): ScriptEvent => ({ f, type: 'fx', fx: 'flash', strength: 1.2 });

const splash = (f: number): ScriptEvent => ({ f, type: 'fx', fx: 'splash', strength: 1.2, x: 60, y: 0 });
const feathers = (f: number): ScriptEvent => ({ f, type: 'fx', fx: 'feathers', strength: 1, x: 40, y: -160 });

/** 여러 공룡이 같이 쓰는 이동: 치고 물러나기, 스쳐 지나가기, 뛰어 내려찍기, 물러섰다 돌진. */
const BACK: ScriptKey[] = [{ f: 0, x: 0 }, { f: 7, x: 60, ease: 'in' }, { f: 10, x: 60 }, { f: 23, x: -110, ease: 'out' }];
const GLIDE: ScriptKey[] = [{ f: 0, x: 0, xo: 0, y: 0 }, { f: 7, x: 60, xo: 0, y: -90, ease: 'in' }, { f: 10, x: 60, xo: 0, y: -110 }, { f: 18, y: -150, ease: 'out' }, { f: 23, x: 280, xo: 1, ease: 'out' }, { f: 24, face: -1 }, { f: 30, y: 0, ease: 'in' }];
/** 상대를 지나 등 뒤로 돌아선다. */
const BEHIND: ScriptKey[] = [{ f: 0, x: 0, xo: 0 }, { f: 2, x: 0, xo: 0 }, { f: 9, x: 270, xo: 1, ease: 'inout' }, { f: 10, face: -1 }, { f: 13, x: 230, xo: 1, ease: 'in' }];
/** 때린 뒤 뒤로 폴짝 뛴다. */
const BACKHOP: ScriptKey[] = [{ f: 0, x: 0, y: 0 }, { f: 6, x: 60, ease: 'in' }, { f: 9, x: 60, y: 0 }, { f: 15, x: -40, y: -120, ease: 'out' }, { f: 21, x: -150, y: 0, ease: 'in' }];
/** 제자리에서 한 바퀴 돌며 다가간다. */
const TWIRL: ScriptKey[] = [{ f: 0, x: 0 }, { f: 4, x: 30, face: -1 }, { f: 9, x: 70, face: 1 }, { f: 12, x: 110, ease: 'in' }];
/** at 프레임에 때릴 때까지 몸을 turns바퀴 돌리며 x만큼 다가간다. */
const whirl = (at: number, x: number, turns: number): ScriptKey[] => [{ f: 0, x: 0 }, ...Array.from({ length: turns * 2 }, (_, i): ScriptKey =>
  ({ f: Math.round((at - 3) * (i + 1) / (turns * 2)), face: i % 2 ? 1 : -1 })), { f: at, x, ease: 'in' }];
const LEAP: ScriptKey[] = [{ f: 0, x: 0, y: 0 }, { f: 4, y: 0 }, { f: 15, x: 90, y: -300, ease: 'out' }, { f: 25, x: 200, y: -40, ease: 'in' }, { f: 28, y: 0 }];
const CHARGE: ScriptKey[] = [{ f: 0, x: 0 }, { f: 8, x: -150, ease: 'out' }, { f: 16, x: -150 }, { f: 25, x: 260, ease: 'in' }];

const HOP: ScriptKey[] = [{ f: 0, x: 0, y: 0 }, { f: 3, y: 0 }, { f: 9, x: 50, y: -150, ease: 'out' }, { f: 14, x: 110, y: -10, ease: 'in' }, { f: 16, y: 0 }];

/** 살짝 뛰어올라 at 프레임에 up 높이에서 때리고 내려온다. */
const jump = (at: number, x: number, up: number): ScriptKey[] => [{ f: 0, x: 0, y: 0 }, { f: 2, y: 0 }, { f: at, x, y: -up, ease: 'out' },
  { f: at + 3, x, y: -up - 20, ease: 'out' }, { f: at + 14, y: 0, ease: 'in' }];

/** 단계별 기본 수치. 공룡마다 다른 것만 덮어쓴다. */
const STEP = {
  LL: { start: 6, frames: 29, drive: 60, reach: 100, push: 30, stun: 16 },
  LH: { start: 7, frames: 36, drive: 60, reach: 100, push: 40, stun: 20 },
  HL: { start: 6, frames: 30, drive: 70, reach: 110, push: 30, stun: 17 },
  HH: { start: 7, frames: 37, drive: 100, reach: 110, push: 40, stun: 16 },
  LLL: { start: 6, frames: 25, drive: 50, reach: 110, push: 180, stun: 14 },
  LLH: { start: 9, frames: 43, drive: 60, reach: 120, push: 120, stun: 20, hit: { knockdown: 34 } },
  LHL: { start: 7, frames: 32, drive: 70, reach: 120, push: 170, stun: 16 },
  LHH: { start: 11, frames: 53, drive: 90, reach: 120, push: 60, stun: 20, hit: { launch: { vx: 400, vy: -800 }, knockdown: 34 } },
  HLL: { start: 6, frames: 28, drive: 60, reach: 115, push: 190, stun: 15 },
  HLH: { start: 12, frames: 52, drive: 90, reach: 125, push: 60, stun: 20, hit: { launch: { vx: 460, vy: -760 }, knockdown: 36 } },
  HHL: { start: 7, frames: 34, drive: 60, reach: 115, push: 90, stun: 18 },
  HHH: { start: 24, frames: 68, drive: 200, reach: 120, push: 60, stun: 20, hit: { launch: { vx: 880, vy: -720 }, knockdown: 44 } },
};

const specs: Record<string, Record<ComboRoute, ComboSpec>> = {
  velociraptor: {
    LL: { name: '파고들어 찌르기', look: 'stab', start: 5, frames: 27, drive: 110, reach: 100, push: 30, stun: 16, poses: LUNGE, tip: [52, -40] },
    LH: { name: '내려 긋기', look: 'claw', start: 7, frames: 34, drive: 105, reach: 100, push: 40, stun: 20, poses: CLAW, tip: [39, -44], events: [slash(7)] },
    HL: { ...STEP.HL, name: '발톱 긋기', look: 'claw', drive: 115, poses: CLAW, tip: [39, -44], events: [slash(6)] },
    HH: { name: '앞발 찌르기', look: 'stab', start: 7, frames: 36, drive: 135, reach: 110, push: 40, stun: 16, poses: LUNGE, tip: [52, -40] },
    LLL: { name: '할퀴고 빠지기', look: 'claw', start: 6, frames: 24, drive: 50, reach: 110, push: 120, stun: 14, poses: CLAW, tip: [39, -44],
      keys: [{ f: 0, x: 0 }, { f: 6, x: 90, ease: 'in' }, { f: 9, x: 90 }, { f: 20, x: -250, ease: 'out' }], events: [slash(6)] },
    LLH: { name: '낫발톱 걷어차기', look: 'kick', start: 9, frames: 42, drive: 110, reach: 130, push: 130, stun: 20, poses: HEAVY, tip: [63, -70], hit: { knockdown: 34 } },
    LHL: { ...STEP.LHL, name: '번개 찌르기', look: 'stab', poses: LUNGE, tip: [52, -40], start: 4, frames: 27, drive: 220, push: 150, events: [dust(1), slash(4)] },
    LHH: { name: '날아 걷어차기', look: 'rise', start: 11, frames: 52, drive: 170, reach: 130, push: 60, stun: 20, poses: HEAVY, tip: [63, -70], windup: [22, 23, 24, 25], keys: jump(11, 170, 120),
      hit: { launch: { vx: 480, vy: -760 }, knockdown: 34 }, events: [slash(11), dust(1)] },
    HLL: { ...STEP.HLL, name: '할퀴고 뒤로 뛰기', look: 'claw', poses: LIGHT, tip: [46, -21], keys: BACKHOP, push: 110, events: [slash(6)] },
    HLH: { ...STEP.HLH, name: '낫발톱 돌려차기', look: 'spin', poses: HEAVY, tip: [63, -70], windup: [56, 32, 23, 24, 25], drive: 110, keys: TWIRL, events: [dust(3), slash(12)] },
    HHL: { name: '뒤로 돌아 할퀴기', look: 'cross', start: 13, frames: 40, drive: 60, reach: 130, push: 50, stun: 18, poses: CLAW, tip: [39, -44], passThrough: true,
      keys: BEHIND, events: [dust(2), dust(10), slash(13)] },
    HHH: { name: '공중 두 발차기', look: 'burst', start: 24, frames: 70, drive: 260, reach: 130, push: 60, stun: 20, poses: HEAVY, windup: [22, 23, 23, 24, 24, 25], tip: [63, -70],
      keys: [{ f: 0, x: 0, y: 0 }, { f: 4, y: 0 }, { f: 15, x: 130, y: -240, ease: 'out' }, { f: 25, x: 260, y: -40, ease: 'in' }, { f: 28, y: 0 }],
      hit: { launch: { vx: 820, vy: -720 }, knockdown: 44 }, events: [dust(4), dust(28, 1.5), shake(26, 0.8)] },
  },
  ankylosaurus: {
    LL: { name: '머리 받기', look: 'stab', start: 6, frames: 30, drive: 60, reach: 80, push: 30, stun: 16, poses: [14, 15, 16, 16, 17, 17, 20, 21], tip: [82, -24] },
    LH: { name: '꼬리 올려치기', look: 'rise', start: 8, frames: 38, drive: 60, reach: 100, push: 40, stun: 21, poses: [22, 23, 26, 26, 25, 24, 28, 29], tip: [83, -98] },
    HL: { ...STEP.HL, name: '어깨로 밀기', look: 'push', poses: LIGHT, tip: [81, -47] },
    HH: { name: '되돌려치기', look: 'rise', start: 8, frames: 40, drive: 100, reach: 110, push: 40, stun: 17, poses: [26, 27, 26, 26, 25, 24, 28, 29], tip: [83, -98] },
    LLL: { name: '몸통 밀어내기', look: 'push', start: 6, frames: 25, drive: 50, reach: 90, push: 230, stun: 14, poses: LIGHT, tip: [81, -47], events: [dust(6)] },
    LLH: { name: '꼬리 휩쓸기', look: 'sweep', start: 10, frames: 46, drive: 50, reach: 120, push: 110, stun: 20, poses: HEAVY, tip: [90, -12], hit: { knockdown: 60 }, events: [dust(10)] },
    LHL: { ...STEP.LHL, name: '이마로 쿵', look: 'stab', poses: [14, 15, 16, 16, 17, 17, 20, 21], tip: [82, -24], push: 190, events: [dust(7)] },
    LHH: { name: '곤봉 내려찍기', look: 'slam', start: 12, frames: 56, drive: 50, reach: 120, push: 60, stun: 20, poses: [25, 25, 24, 24, 26, 27, 28, 29], tip: [90, -12],
      hit: { launch: { vx: 260, vy: -900 }, knockdown: 36 }, events: [dust(12, 1.4), shake(12, 0.6)] },
    HLL: { ...STEP.HLL, name: '꼬리 되돌리기', look: 'sweep', poses: HEAVY, tip: [90, -12], push: 200, events: [dust(6)] },
    HLH: { ...STEP.HLH, name: '곤봉 쳐올리기', look: 'rise', poses: [23, 27, 26, 26, 25, 24, 28, 29], tip: [83, -98], hit: { launch: { vx: 220, vy: -980 }, knockdown: 36 }, events: [dust(12), shake(12, 0.5)] },
    HHL: { name: '꼬리로 띄우기', look: 'rise', start: 8, frames: 38, drive: 60, reach: 110, push: 40, stun: 18, poses: [26, 27, 26, 26, 25, 24, 28, 29], tip: [83, -98],
      hit: { launch: { vx: 180, vy: -1050 }, knockdown: 18 } },
    HHH: { name: '회전 곤봉', look: 'spin', start: 32, frames: 84, drive: 180, reach: 120, push: 60, stun: 20, poses: HEAVY,
      windup: [24, 24, 25, 25, 24, 24, 25, 25], keys: whirl(32, 180, 2), tip: [90, -12],
      hit: { launch: { vx: 1050, vy: -760 }, knockdown: 48 }, events: [dust(10), dust(22), shake(32, 0.9)] },
  },
  dilophosaurus: {
    LL: { name: '물러나며 할퀴기', look: 'claw', start: 5, frames: 27, drive: 50, reach: 100, push: 40, stun: 16, poses: [52, 53, 53, 53, 56, 57, 58, 59], tip: [43, -44],
      keys: [{ f: 0, x: 0 }, { f: 5, x: 50, ease: 'in' }, { f: 14, x: 50 }, { f: 24, x: -60, ease: 'out' }] },
    LH: { name: '볏 들이밀기', look: 'push', start: 7, frames: 34, drive: 70, reach: 100, push: 40, stun: 20, poses: LUNGE, tip: [50, -45] },
    HL: { ...STEP.HL, name: '다가가 할퀴기', look: 'claw', poses: CLAW, tip: [43, -44], events: [slash(6)] },
    HH: { name: '목 휘둘러치기', look: 'kick', start: 7, frames: 36, drive: 110, reach: 110, push: 40, stun: 16, poses: SWIPE, tip: [53, -47] },
    LLL: { name: '볏으로 밀어내기', look: 'push', start: 6, frames: 25, drive: 60, reach: 100, push: 200, stun: 14, poses: LUNGE, tip: [50, -45] },
    LLH: { name: '두 발톱 내리치기', look: 'claw', start: 9, frames: 42, drive: 60, reach: 110, push: 120, stun: 20, poses: CLAW, tip: [43, -44], hit: { knockdown: 34 }, events: [slash(9)] },
    LHL: { ...STEP.LHL, name: '목으로 톡 치기', look: 'kick', poses: SWIPE, tip: [53, -47], push: 180 },
    LHH: { name: '뛰어올라 할퀴기', look: 'rise', start: 11, frames: 52, drive: 90, reach: 120, push: 60, stun: 20, poses: CLAW, tip: [43, -44], windup: [22, 53, 54, 55], keys: jump(11, 90, 130),
      hit: { launch: { vx: 420, vy: -780 }, knockdown: 34 }, events: [slash(11), dust(1)] },
    HLL: { ...STEP.HLL, name: '볏으로 콕 찌르기', look: 'stab', poses: LUNGE, tip: [50, -45], keys: BACK, push: 120 },
    HLH: { ...STEP.HLH, name: '번쩍 쳐올리기', look: 'rays', poses: HEAVY, tip: [48, -72], hit: { launch: { vx: 300, vy: -900 }, knockdown: 36 }, events: [flash(12), dust(1)] },
    HHL: { name: '번쩍 뒤로 빠지기', look: 'rays', start: 7, frames: 32, drive: 40, reach: 120, push: 170, stun: 20, poses: HEAVY, tip: [48, -72],
      keys: [{ f: 0, x: 0 }, { f: 7, x: 40, ease: 'in' }, { f: 10, x: 40 }, { f: 23, x: -320, ease: 'out' }], events: [flash(7), dust(12)] },
    HHH: { name: '번쩍 들이받기', look: 'burst', start: 24, frames: 66, drive: 230, reach: 120, push: 60, stun: 20, poses: LUNGE,
      windup: [53, 53, 54, 54, 26, 27, 31, 33], tip: [50, -45],
      keys: [{ f: 0, x: 0 }, { f: 8, x: -30, ease: 'out' }, { f: 17, x: -30 }, { f: 25, x: 230, ease: 'in' }],
      hit: { launch: { vx: 900, vy: -700 }, knockdown: 44 }, events: [flash(13), dust(18, 1.2), shake(24, 0.7)] },
  },
  tyrannosaurus: {
    LL: { ...STEP.LL, name: '덥석 물기', look: 'bite', poses: LUNGE, tip: [80, -60] },
    LH: { ...STEP.LH, name: '머리 내리찍기', look: 'chop', poses: CLAW, tip: [69, -34] },
    HL: { ...STEP.HL, name: '머리 휘두르기', look: 'kick', poses: LIGHT, tip: [79, -78] },
    HH: { ...STEP.HH, name: '고개 쳐올리기', look: 'rise', poses: [26, 27, 27, 26, 33, 32, 36, 37], tip: [60, -98] },
    LLL: { ...STEP.LLL, name: '머리로 밀어내기', look: 'push', poses: LIGHT, tip: [79, -78], push: 210, events: [dust(6)] },
    LLH: { ...STEP.LLH, name: '물어서 내팽개치기', look: 'bite', poses: LUNGE, tip: [80, -60] },
    LHL: { ...STEP.LHL, name: '물고 빠지기', look: 'bite', poses: LUNGE, tip: [80, -60], keys: BACK, push: 120 },
    LHH: { ...STEP.LHH, name: '머리 망치', look: 'slam', poses: CLAW, tip: [69, -34], events: [dust(12, 1.4), shake(12, 0.6)] },
    HLL: { ...STEP.HLL, name: '잇달아 물기', look: 'bite', poses: LUNGE, tip: [80, -60], drive: 90, start: 13, frames: 35, lead: { f: 5 } },
    HLH: { ...STEP.HLH, name: '물어 올려 던지기', look: 'rise', start: 15, frames: 55, poses: [56, 57, 57, 56, 33, 32, 36, 37], tip: [60, -98], lead: { f: 7, look: 'bite', poses: LUNGE, tip: [80, -60] },
      hit: { launch: { vx: 420, vy: -920 }, knockdown: 38 }, events: [dust(15, 1.2), shake(15, 0.6)] },
    HHL: { ...STEP.HHL, name: '돌진 박치기', look: 'dash', poses: LUNGE, tip: [80, -60], drive: 130, push: 150 },
    HHH: { ...STEP.HHH, name: '포효하고 물어뜯기', look: 'burst', poses: LUNGE, tip: [80, -60], windup: [30, 31, 32, 33, 32, 33, 32, 33], events: [roar(9), roar(14), shake(9, 0.9), dust(24, 1.4), shake(24, 1)] },
  },
  triceratops: {
    LL: { ...STEP.LL, name: '낮게 찌르기', look: 'stab', poses: [22, 23, 24, 24, 25, 25, 24, 22], tip: [74, -48] },
    LH: { ...STEP.LH, name: '뿔 치켜들기', look: 'rise', poses: HEAVY, tip: [74, -87] },
    HL: { ...STEP.HL, name: '콧뿔 찌르기', look: 'stab', poses: [22, 23, 24, 24, 25, 25, 24, 22], tip: [74, -48] },
    HH: { ...STEP.HH, name: '어깨로 받기', look: 'push', poses: LUNGE, tip: [76, -75] },
    LLL: { ...STEP.LLL, name: '프릴로 밀치기', look: 'push', poses: LIGHT, tip: [66, -64], push: 360, events: [dust(6)] },
    LLH: { ...STEP.LLH, name: '세 뿔 찌르기', look: 'stab', poses: [22, 23, 24, 24, 25, 25, 24, 22], tip: [74, -48] },
    LHL: { ...STEP.LHL, name: '치고 물러나기', look: 'kick', poses: [22, 23, 24, 26, 18, 19, 20, 21], tip: [66, -64], keys: BACK, push: 130 },
    LHH: { ...STEP.LHH, name: '뿔로 걷어올리기', look: 'rise', poses: [24, 25, 25, 25, 26, 27, 28, 29], tip: [74, -87], events: [dust(11)] },
    HLL: { ...STEP.HLL, name: '어깨로 밀치기', look: 'push', poses: LUNGE, tip: [76, -75], drive: 90, push: 260, events: [dust(3)] },
    HLH: { ...STEP.HLH, name: '땅 박차고 들이받기', look: 'dash', poses: [31, 32, 33, 33, 34, 35, 36, 37], tip: [76, -75], drive: 170, hit: { launch: { vx: 760, vy: -560 }, knockdown: 40 }, events: [dust(2), dust(8, 1.3), shake(12, 0.6)] },
    HHL: { ...STEP.HHL, name: '짧은 돌진', look: 'dash', poses: [31, 33, 34, 34, 18, 35, 36, 37], tip: [66, -64], drive: 140, push: 150, events: [dust(2)] },
    HHH: { ...STEP.HHH, name: '앞발 들어 내려찍기', look: 'slam', poses: [26, 27, 28, 27, 25, 25, 24, 22], tip: [74, -48], windup: [24, 26, 27, 28, 28, 27], events: [dust(24, 1.6), shake(24, 1)] },
  },
  spinosaurus: {
    LL: { ...STEP.LL, name: '긴 주둥이 물기', look: 'bite', poses: LUNGE, tip: [93, -61] },
    LH: { ...STEP.LH, name: '앞발 내려치기', look: 'claw', poses: CLAW, tip: [67, -36], events: [slash(7)] },
    HL: { ...STEP.HL, name: '앞발 내려긋기', look: 'claw', poses: CLAW, tip: [67, -36], events: [slash(6)] },
    HH: { ...STEP.HH, name: '되감아 할퀴기', look: 'claw', poses: LIGHT, tip: [43, -64], events: [slash(7)] },
    LLL: { ...STEP.LLL, name: '주둥이 찌르기', look: 'stab', poses: LUNGE, tip: [93, -61], push: 150 },
    LLH: { ...STEP.LLH, name: '꼬리 돌려치기', look: 'sweep', poses: HEAVY, tip: [87, -46], events: [dust(9)] },
    LHL: { ...STEP.LHL, name: '옆으로 물기', look: 'bite', poses: SWIPE, tip: [84, -80], push: 180 },
    LHH: { ...STEP.LHH, name: '물보라 올려치기', look: 'rise', poses: [56, 57, 57, 56, 18, 19, 20, 21], tip: [43, -64], hit: { launch: { vx: -160, vy: -820 }, knockdown: 34 }, events: [splash(11)] },
    HLL: { ...STEP.HLL, name: '앞발로 밀치기', look: 'push', poses: LIGHT, tip: [43, -64], push: 210 },
    HLH: { ...STEP.HLH, name: '꼬리 걸어 넘기기', look: 'sweep', poses: HEAVY, tip: [87, -46], push: 130, hit: { knockdown: 56 }, events: [splash(12), dust(12), shake(12, 0.5)] },
    HHL: { ...STEP.HHL, name: '물고 물러나기', look: 'bite', poses: LUNGE, tip: [93, -61], keys: BACK, push: 130 },
    HHH: { ...STEP.HHH, name: '꼬리 회오리', look: 'spin', poses: HEAVY, tip: [87, -46], windup: [24, 24, 25, 25, 24, 24, 25, 25], keys: whirl(24, 200, 2), events: [splash(12), splash(24), shake(24, 0.8)] },
  },
  stegosaurus: {
    LL: { ...STEP.LL, name: '가시 되돌려 치기', look: 'claw', poses: [60, 61, 62, 17, 64, 65, 66, 67], tip: [82, -48] },
    LH: { ...STEP.LH, name: '앞몸 내리찍기', look: 'slam', poses: [52, 53, 53, 33, 34, 35, 36, 37], tip: [74, -32] },
    HL: { ...STEP.HL, name: '머리로 쿡 찌르기', look: 'stab', poses: [22, 23, 25, 25, 26, 27, 28, 29], tip: [84, -38] },
    HH: { ...STEP.HH, name: '가시 휘두르기', look: 'claw', poses: LIGHT, tip: [82, -48] },
    LLL: { ...STEP.LLL, name: '몸으로 밀기', look: 'push', poses: [22, 23, 25, 25, 26, 27, 28, 29], tip: [84, -38], push: 230, events: [dust(6)] },
    LLH: { ...STEP.LLH, name: '가시 꼬리 쓸기', look: 'sweep', poses: [52, 53, 54, 17, 56, 57, 58, 59], tip: [82, -48], events: [dust(9)] },
    LHL: { ...STEP.LHL, name: '꼬리 가시 긋기', look: 'claw', poses: [60, 61, 62, 17, 64, 65, 66, 67], tip: [82, -48], events: [slash(7)] },
    LHH: { ...STEP.LHH, name: '꼬리 걸어 올리기', look: 'rise', poses: [31, 33, 16, 17, 18, 19, 20, 21], tip: [82, -48], hit: { launch: { vx: 90, vy: -1000 }, knockdown: 34 }, events: [dust(11)] },
    HLL: { ...STEP.HLL, name: '꼬리로 밀어내기', look: 'sweep', poses: LIGHT, tip: [82, -48], push: 220, events: [dust(6)] },
    HLH: { ...STEP.HLH, name: '앞발 쿵 찍기', look: 'chop', poses: [52, 53, 54, 53, 34, 35, 36, 37], tip: [74, -32], hit: { launch: { vx: 240, vy: -860 }, knockdown: 38 }, events: [dust(12, 1.5), shake(12, 0.8)] },
    HHL: { ...STEP.HHL, name: '가시 할퀴기', look: 'claw', poses: [60, 61, 62, 17, 64, 65, 66, 67], tip: [82, -48], events: [slash(7)] },
    HHH: { ...STEP.HHH, name: '일어서서 내려찍기', look: 'slam', poses: [52, 53, 53, 33, 34, 35, 36, 37], tip: [74, -32], windup: [53, 54, 54, 58, 54, 58, 54, 55], events: [dust(24, 1.6), shake(24, 1)] },
  },
  carnotaurus: {
    LL: { ...STEP.LL, name: '낮은 뿔 찌르기', look: 'stab', poses: [22, 23, 25, 25, 26, 27, 28, 29], tip: [64, -55] },
    LH: { ...STEP.LH, name: '머리 받기', look: 'push', poses: HEAVY, tip: [64, -55] },
    HL: { ...STEP.HL, name: '뿔 들이밀기', look: 'stab', poses: HEAVY, tip: [64, -55] },
    HH: { ...STEP.HH, name: '몸 던져 박치기', look: 'push', poses: LUNGE, tip: [65, -43] },
    LLL: { ...STEP.LLL, name: '뿔로 밀어내기', look: 'push', poses: LIGHT, tip: [70, -64], push: 200 },
    LLH: { ...STEP.LLH, name: '몸 날려 들이받기', look: 'dash', poses: LUNGE, tip: [65, -43], keys: jump(9, 110, 60), events: [dust(3)] },
    LHL: { ...STEP.LHL, name: '고개 돌려 치기', look: 'kick', poses: LIGHT, tip: [70, -64], push: 190 },
    LHH: { ...STEP.LHH, name: '뿔 걸어 올리기', look: 'rise', poses: [26, 27, 27, 26, 18, 24, 28, 29], tip: [70, -64] },
    HLL: { ...STEP.HLL, name: '짧게 들이받기', look: 'dash', poses: LUNGE, tip: [65, -43], drive: 100, push: 220, events: [dust(2)] },
    HLH: { ...STEP.HLH, name: '뿔로 떠 던지기', look: 'kick', poses: [26, 27, 27, 26, 18, 24, 28, 29], tip: [70, -64], hit: { launch: { vx: 260, vy: -980 }, knockdown: 38 }, events: [dust(12), shake(12, 0.4)] },
    HHL: { ...STEP.HHL, name: '치고 빠지기', look: 'stab', poses: HEAVY, tip: [64, -55], keys: BACK, push: 130 },
    HHH: { ...STEP.HHH, name: '투우 대돌진', look: 'burst', poses: LUNGE, tip: [65, -43], windup: [31, 32, 31, 32, 31, 32, 33], drive: 260, keys: CHARGE, hit: { launch: { vx: 1400, vy: -600 }, knockdown: 44 }, events: [dust(4), dust(10), dust(18, 1.3), shake(24, 0.9)] },
  },
  pachycephalosaurus: {
    LL: { ...STEP.LL, name: '이마 콩콩', look: 'stab', start: 12, frames: 35, lead: { f: 5 }, poses: [52, 53, 53, 53, 56, 57, 58, 59], tip: [52, -37] },
    LH: { ...STEP.LH, name: '박치기', look: 'push', poses: CLAW, tip: [52, -37] },
    HL: { ...STEP.HL, name: '이마로 콩', look: 'stab', poses: CLAW, tip: [52, -37] },
    HH: { ...STEP.HH, name: '한 번 더 박치기', look: 'stab', poses: LIGHT, tip: [62, -53] },
    LLL: { ...STEP.LLL, name: '머리로 밀치기', look: 'push', poses: SWIPE, tip: [62, -53], push: 190, hit: { daze: true } },
    LLH: { ...STEP.LLH, name: '파고들어 박치기', look: 'dash', poses: [52, 53, 24, 24, 27, 27, 28, 29], tip: [58, -23], drive: 110, events: [dust(3)] },
    LHL: { ...STEP.LHL, name: '튕겨 나가기', look: 'push', poses: SWIPE, tip: [62, -53], keys: BACK, push: 130 },
    LHH: { ...STEP.LHH, name: '솟구쳐 박치기', look: 'rise', poses: [56, 57, 57, 56, 31, 36, 28, 29], tip: [42, -90], windup: [56, 57, 57, 31], keys: jump(11, 90, 90), events: [dust(4, 1.2)] },
    HLL: { ...STEP.HLL, name: '잇달아 박치기', look: 'push', poses: LIGHT, tip: [62, -53], drive: 80, push: 190, start: 13, frames: 35, lead: { f: 5 } },
    HLH: { ...STEP.HLH, name: '곤두박질 박치기', look: 'chop', start: 14, frames: 54, poses: [53, 54, 55, 24, 27, 27, 28, 29], tip: [58, -23], keys: HOP, events: [dust(3), dust(15, 1.3), shake(14, 0.7)] },
    HHL: { ...STEP.HHL, name: '콩 찍고 빠지기', look: 'stab', poses: LIGHT, tip: [62, -53], keys: BACK, push: 130 },
    HHH: { ...STEP.HHH, name: '공중제비 박치기', look: 'slam', poses: HEAVY, tip: [45, -25], windup: [22, 23, 31, 36, 32, 25], drive: 200, frames: 70, keys: LEAP, events: [dust(4), dust(28, 1.5), shake(26, 0.8)] },
  },
  // 그림은 expansion/build.py가 만든 칸을 쓴다: 14~ 부리, 22~ 볏, 30~ 울음, 52 숙이기, 53 들어올리기, 54 일어서기, 55 앞발 찍기.
  parasaurolophus: {
    LL: { ...STEP.LL, name: '부리로 또 콕', look: 'stab', poses: [20, 16, 16, 17, 56, 56, 20, 21], tip: [111, -75] },
    LH: { ...STEP.LH, name: '볏으로 밀기', look: 'push', poses: [23, 23, 24, 24, 25, 62, 28, 29], tip: [84, -70] },
    HL: { ...STEP.HL, name: '고개 들어 툭', look: 'rise', poses: [63, 52, 52, 58, 53, 61, 20, 21], tip: [76, -106] },
    HH: { ...STEP.HH, name: '볏 되돌려치기', look: 'chop', poses: [23, 24, 23, 25, 26, 27, 28, 29], tip: [86, -46] },
    LLL: { ...STEP.LLL, name: '빽 소리쳐 밀기', look: 'gust', poses: [30, 31, 31, 33, 34, 59, 33, 30], tip: [104, -76], push: 250, events: [shake(6, 0.4), { f: 5, type: 'fx', fx: 'shout' }] },
    LLH: { ...STEP.LLH, name: '볏으로 발 걸기', look: 'sweep', poses: [63, 10, 52, 52, 58, 52, 63, 21], tip: [98, -12], drive: 80, hit: { knockdown: 40 }, events: [dust(9)] },
    LHL: { ...STEP.LHL, name: '달려들어 콕', look: 'dash', poses: [15, 16, 16, 17, 18, 56, 20, 21], tip: [112, -80], drive: 130, push: 200, events: [dust(2)] },
    LHH: { ...STEP.LHH, name: '볏 걸어 올리기', look: 'rise', poses: [63, 52, 58, 52, 53, 53, 61, 21], tip: [76, -106], events: [dust(11)] },
    HLL: { ...STEP.HLL, name: '부리로 콕콕', look: 'stab', start: 13, frames: 35, lead: { f: 5, poses: [20, 16, 16, 17, 56, 56, 20, 21], tip: [111, -75] }, poses: [15, 16, 16, 17, 18, 19, 20, 21], tip: [112, -80], drive: 80, push: 190 },
    HLH: { ...STEP.HLH, name: '번쩍 일어나 찍기', look: 'slam', start: 14, frames: 55, poses: [57, 54, 54, 57, 55, 60, 28, 29], tip: [72, -10], events: [dust(14, 1.5), shake(14, 0.9)] },
    HHL: { ...STEP.HHL, name: '콕 찍고 물러나기', look: 'stab', poses: [15, 16, 16, 17, 18, 56, 20, 21], tip: [112, -80], keys: BACK, push: 130 },
    HHH: { ...STEP.HHH, name: '껑충 뛰어 볏 찍기', look: 'chop', poses: [63, 10, 11, 12, 26, 27, 65, 29], windup: [10, 11, 11, 12, 24, 25], tip: [86, -40], frames: 70, keys: LEAP, events: [dust(4), dust(28, 1.5), shake(26, 0.9)] },
  },
  therizinosaurus: {
    LL: { ...STEP.LL, name: '되돌려 할퀴기', look: 'claw', drive: 90, poses: [52, 53, 54, 55, 56, 57, 58, 59], tip: [52, -38], events: [slash(5)] },
    LH: { ...STEP.LH, name: '내려 베기', look: 'claw', drive: 90, poses: CLAW, tip: [52, -38], events: [slash(7)] },
    HL: { ...STEP.HL, name: '되돌려 찌르기', look: 'stab', poses: LIGHT, tip: [74, -45] },
    HH: { ...STEP.HH, name: '손끝 찌르기', look: 'stab', poses: LIGHT, tip: [74, -45] },
    LLL: { ...STEP.LLL, name: '발톱 찌르기', look: 'stab', poses: SWIPE, tip: [74, -45], push: 150 },
    LLH: { ...STEP.LLH, name: '무릎 베기', look: 'sweep', poses: HEAVY, tip: [62, -20], drive: 130, reach: 170, events: [slash(9)] },
    LHL: { ...STEP.LHL, name: '옆으로 베기', look: 'swipe', poses: SWIPE, tip: [74, -45], events: [slash(7)] },
    LHH: { ...STEP.LHH, name: '발톱 올려 베기', look: 'rise', poses: [22, 23, 26, 26, 27, 28, 28, 29], tip: [67, -108], events: [slash(11)] },
    HLL: { ...STEP.HLL, name: '발톱 내려 긋기', look: 'claw', poses: CLAW, tip: [52, -38], drive: 90, push: 180, events: [slash(6)] },
    HLH: { ...STEP.HLH, name: '반 바퀴 돌아 베기', look: 'chop', poses: [30, 31, 32, 33, 34, 35, 36, 37], tip: [59, -41], windup: [31, 32, 33], drive: 120, events: [feathers(6), slash(12)] },
    HHL: { ...STEP.HHL, name: '가위 베기', look: 'cross', poses: CLAW, tip: [52, -38], events: [slash(7)] },
    HHH: { ...STEP.HHH, name: '발톱 돌개바람', look: 'spin', poses: LUNGE, tip: [59, -41], windup: [31, 32, 33, 34, 35, 36, 31, 32, 33], events: [feathers(10), feathers(18), shake(24, 0.7)] },
  },
  brachiosaurus: {
    LL: { ...STEP.LL, name: '앞발 치기', look: 'kick', drive: 90, poses: [22, 28, 27, 27, 26, 27, 28, 29], tip: [80, -23] },
    LH: { ...STEP.LH, name: '머리 내리찍기', look: 'chop', poses: CLAW, tip: [90, -12] },
    HL: { ...STEP.HL, name: '목 흔들어 치기', look: 'kick', poses: SWIPE, tip: [120, -100] },
    HH: { ...STEP.HH, name: '앞발 밀치기', look: 'push', poses: HEAVY, tip: [80, -23] },
    LLL: { ...STEP.LLL, name: '목으로 밀어내기', look: 'push', poses: LIGHT, tip: [121, -100], push: 230 },
    LLH: { ...STEP.LLH, name: '목 휩쓸기', look: 'sweep', poses: CLAW, tip: [90, -12], events: [dust(9)] },
    LHL: { ...STEP.LHL, name: '앞발로 톡 차기', look: 'kick', poses: [22, 28, 27, 27, 26, 27, 28, 29], tip: [80, -23], drive: 110, push: 190 },
    LHH: { ...STEP.LHH, name: '목 걷어올리기', look: 'rise', poses: [56, 57, 57, 56, 18, 19, 20, 21], tip: [121, -100] },
    HLL: { ...STEP.HLL, name: '이마로 밀기', look: 'push', poses: LIGHT, tip: [121, -100], push: 240 },
    HLH: { ...STEP.HLH, name: '긴 목 망치', look: 'chop', poses: CLAW, tip: [90, -12], windup: [53, 54, 54, 55], events: [dust(12, 1.6), shake(12, 1)] },
    HHL: { ...STEP.HHL, name: '목 채찍', look: 'kick', poses: SWIPE, tip: [120, -100] },
    HHH: { ...STEP.HHH, name: '쿵쿵 내려찍기', look: 'slam', poses: HEAVY, tip: [80, -23], reach: 200, windup: [23, 24, 25], start: 33, frames: 76, lead: { f: 20 },
      keys: [{ f: 0, x: 0 }, { f: 20, x: 160, ease: 'in' }, { f: 23, x: 160 }, { f: 33, x: 280, ease: 'in' }], events: [dust(20, 1.4), shake(20, 0.8), dust(33, 2), shake(33, 1.3)] },
  },
  pteranodon: {
    LL: { ...STEP.LL, name: '폴짝 쪼기', look: 'stab', keys: jump(6, 60, 80), poses: [30, 31, 32, 32, 33, 34, 28, 29], tip: [46, -62] },
    LH: { ...STEP.LH, name: '날개 치기', look: 'sweep', poses: CLAW, tip: [53, -6] },
    HL: { ...STEP.HL, name: '부리 콕콕', look: 'stab', start: 12, frames: 35, lead: { f: 6 }, poses: LIGHT, tip: [58, -47] },
    HH: { ...STEP.HH, name: '날아 쪼기', look: 'stab', keys: jump(7, 100, 110), poses: LUNGE, tip: [58, -34] },
    LLL: { ...STEP.LLL, name: '날갯바람', look: 'gust', poses: LUNGE, tip: [58, -34], push: 260, events: [feathers(6)] },
    LLH: { ...STEP.LLH, name: '날개 쓸기', look: 'sweep', poses: CLAW, tip: [53, -6], events: [feathers(9)] },
    LHL: { ...STEP.LHL, name: '날개로 밀치기', look: 'push', poses: LUNGE, tip: [58, -34], push: 200, events: [feathers(7)] },
    LHH: { ...STEP.LHH, name: '부리 올려치기', look: 'rise', poses: [56, 57, 57, 56, 33, 32, 28, 29], tip: [46, -62], hit: { launch: { vx: 160, vy: -1180 }, knockdown: 34 }, events: [feathers(11)] },
    HLL: { ...STEP.HLL, name: '날개 끝 치기', look: 'sweep', poses: CLAW, tip: [53, -6], push: 180 },
    HLH: { ...STEP.HLH, name: '솟았다 내리쪼기', look: 'dive', start: 14, frames: 54, poses: [30, 31, 24, 25, 26, 27, 28, 29], tip: [44, -4], keys: HOP, events: [feathers(3), dust(15, 1.2), shake(14, 0.5)] },
    HHL: { ...STEP.HHL, name: '스쳐 날기', look: 'dash', poses: LUNGE, tip: [58, -34], keys: GLIDE, passThrough: true, events: [feathers(8)] },
    HHH: { ...STEP.HHH, name: '하늘에서 내리꽂기', look: 'slam', poses: HEAVY, tip: [44, -4], windup: [30, 31, 32, 33, 24, 25], drive: 200, frames: 70, keys: LEAP, events: [dust(4), dust(28, 1.4), shake(26, 0.7)] },
  },
};

/**
 * 차례마다 상대가 받는 피해의 합(공룡 힘을 곱하기 전). 많이 이을수록, 강이 많을수록 아프고 강강강이 가장 아프다.
 * 늦게 눌러 첫 공격이 더 들어갔어도, 빨리 눌러 첫 공격이 덜 들어갔어도 합은 같다.
 */
export const ROUTE_DAMAGE: Record<string, number> = {
  L: 10, H: 18, LL: 16, LH: 18, HL: 21, HH: 22,
  LLL: 21, LLH: 24, LHL: 23, LHH: 27, HLL: 25, HLH: 28, HHL: 27, HHH: 33,
  // 띄우기(R)와 그 뒤의 공중 공격. 세 번째 약은 마무리로 나간다.
  R: 10, RL: 14, RLL: 17, RH: 24, RLH: 26, RLLH: 28,
};
/** 두 번 때리는 기술에서 첫 타가 가져가는 몫. 합은 한 번 때리는 기술과 같다. */
const LEAD_SHARE = 0.4;
/** 이어 친 공격이 아무리 못해도 더하는 피해. */
export const LINK_MIN_DAMAGE = 3;

export const hasCombos = (id: string): boolean => id in specs;
export const comboName = (id: string, route: ComboRoute): string => specs[id][route].name;
/** 그 차례의 마지막 공격인지. 띄운 뒤에는 강이 마무리다. */
export const isFinisher = (route: string | undefined): boolean => !!route && (route[0] === 'R' ? route.endsWith('H') : route.length === 3);

/** 그림 정보. 이동·판정은 comboMoves가 만든 스크립트를 따른다. */
const arts = new Map<string, ComboSpec>(Object.entries(specs).flatMap(([id, set]) =>
  COMBO_ROUTES.map((route) => [`${id}_${route}`, set[route]] as const)));
export const comboArt = (moveId: string, blow = 1): Pick<ComboSpec, 'poses' | 'windup' | 'tip' | 'look'> | undefined => {
  const art = arts.get(moveId);
  return art?.lead && blow === 0 ? { ...art, ...art.lead } : art;
};

/** 끝내기가 맞는 순간 더 멈추는 프레임. 멈춘 동안 누른 단추는 기억된다. */
export const finisherStop = (route: string | undefined): number =>
  route === 'HHH' || (route?.[0] === 'R' && isFinisher(route)) ? 9 : route === 'LHH' || route === 'HLH' ? 5 : isFinisher(route) ? 2 : 0;

/** opening이면 두 번 때리는 기술의 첫 타. */
export const comboLook = (moveId: string | undefined, opening = false): ComboLook | undefined => comboArt(moveId ?? '', opening ? 0 : 1)?.look;

/** front는 그림의 앞끝, body는 판정 상자의 기준이 되는 몸 앞끝(둘 다 중심에서 px). */
export function comboMoves(id: string, base: Record<'light' | 'heavy', MoveData>, front: number, body: number): ComboSet {
  const set = specs[id];
  return Object.fromEntries(COMBO_ROUTES.map((route): [ComboRoute, MoveData] => {
    const s = set[route];
    const kind = route.endsWith('L') ? 'light' : 'heavy';
    const damage = ROUTE_DAMAGE[route] - ROUTE_DAMAGE[route.slice(0, -1)];
    const first = s.lead ? damage * LEAD_SHARE : 0, box = { x: -body, y: -420, w: front + s.reach, h: 420 };
    const script: MoveScript = {
      frames: s.frames,
      reach: s.reach,
      passThrough: s.passThrough,
      keys: s.keys ?? [{ f: 0, x: 0 }, { f: s.start, x: s.drive, ease: 'in' }],
      hits: [
        ...(s.lead ? [{ from: s.lead.f, to: s.lead.f + 1, box, damage: first, knockback: 20, hitstun: s.start - s.lead.f + 12, hitstop: 8 }] : []),
        { from: s.start, to: s.start + 2, box, damage: damage - first, knockback: s.push, hitstun: s.stun, hitstop: 8, ...s.hit },
      ],
      events: s.events,
    };
    return [route, {
      ...base[kind], id: `${id}_${route}`, name: s.name, startupFrames: s.start, activeFrames: 3,
      recoveryFrames: s.frames - s.start - 3, damage, knockback: s.push,
      hitstunFrames: s.stun, hitstopFrames: 8, hitboxes: [], script,
    }];
  })) as ComboSet;
}
