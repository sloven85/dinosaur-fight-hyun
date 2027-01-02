import type { MoveData } from './types';

/**
 * 공룡마다 하나씩 갖는 개성. 약공격과 잡기가 같은 개성을 보여 준다.
 * 여기 글은 기술표에 그대로 나온다. 잡기 쪽 수치는 grabs.ts에 있다.
 */
export interface Trait { tag: string; light: string; grab: string }

export const TRAITS: Record<string, Trait> = {
  tyrannosaurus: { tag: '무는 힘', light: '두 번째 물기가 더 아파요', grab: '가장 아픈 잡기' },
  triceratops: { tag: '안 밀림', light: '약 한 대는 버티며 찔러요', grab: '뒤로 멀리 넘겨요' },
  velociraptor: { tag: '재빠름', light: '세 번 맞히고 뒤로 누르면 빠져요', grab: '약하지만 금방 끝나요' },
  spinosaurus: { tag: '물의 힘', light: '맞은 상대를 끌어당겨요', grab: '물보라와 함께 내리찍어요' },
  ankylosaurus: { tag: '단단함', light: '크게 밀어내요', grab: '상대가 늦게 일어나요' },
  stegosaurus: { tag: '가시', light: '막아도 조금 아파요', grab: '가시로 여러 번 찔러요' },
  carnotaurus: { tag: '돌진', light: '앞으로 누르면 달려들며 받아요', grab: '벽까지 밀면 더 아파요' },
  pachycephalosaurus: { tag: '돌머리', light: '약약약을 다 맞히면 어질어질', grab: '일어날 때 어질어질' },
  therizinosaurus: { tag: '긴 발톱', light: '발톱 끝에 맞으면 더 아파요', grab: '멀리서도 잡아요' },
  dilophosaurus: { tag: '속임수', light: '아래로 누르면 치는 척만 해요', grab: '던지고 뒤로 사라져요' },
  brachiosaurus: { tag: '거대함', light: '가장 멀리 닿아요', grab: '던지면 땅이 흔들려요' },
  parasaurolophus: { tag: '메아리', light: '긴 부리가 멀리까지 닿아요', grab: '볏으로 떠서 발라당 뒤집어요' },
  pteranodon: { tag: '하늘', light: '맞히고 살짝 떠올라요', grab: '하늘 높이 던져요' },
};

/** 스테고 가시: 약공격을 막아도 들어가는 피해. */
export const THORN_DAMAGE = 2;
/** 테리지노 발톱 끝: 두 몸이 이만큼(px) 넘게 떨어져 맞으면 더 아프다. */
export const CLAW_TIP_GAP = 40;
export const CLAW_TIP_DAMAGE = 5;
/** 스피노가 끌어당기는 거리(px). */
export const PULL = 110;
/** 어질어질한 시간과, 풀린 뒤 다시 걸리지 않는 시간(틱). */
export const DAZE_FRAMES = 34;
export const DAZE_REST = 300;
/** 카르노가 앞을 누르고 약공격할 때 더 나가는 거리(px). */
const LUNGE = 110;

/** 강공격을 맞힌 뒤의 움직임: 벨로는 발로 차고 뒤로 튕겨 나오고, 프테라는 상대를 넘어 날아간다. */
export const HEAVY_HOPS: Record<string, { vy: number; frames: number; perFrame: number }> = {
  velociraptor: { vy: -640, frames: 30, perFrame: -18 },
  pteranodon: { vy: -900, frames: 34, perFrame: 15 },
};
/** 막기를 부쉈을 때 상대가 휘청이는 시간(틱). */
export const BREAK_FRAMES = 30;

/** 작은 몸을 빠른 발로 채우는 공룡: 대시·백스텝이 더 빠르고 멀며, 때릴 때도 더 깊이 파고든다(걷기는 speedScale). */
export interface Quick { dash: number; back: number; light: number; command: number; stride: number }
export const QUICK: Record<string, Quick> = { velociraptor: { dash: 1.25, back: 1.2, light: 50, command: 1.5, stride: 1.4 } };

export const isFirstLight = (move: MoveData | undefined, id: string): boolean => move?.id === `${id}_light`;

/** 앞으로 더 달려들며 때리고 그 자리에 선다. */
export function lunge(move: MoveData, by = LUNGE): MoveData {
  const script = move.script!, from = move.startupFrames;
  return { ...move, script: { ...script, keys: script.keys.map((k) => (k.x === undefined || k.f < from ? k : { ...k, x: k.x + by })) } };
}
