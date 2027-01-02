import type { MoveData } from './types';

// 첫 idle 프레임의 불투명 오른끝 - anchor.x. 호흡에 따라 판정이 떨리지 않게 고정한다.
export const FRONT: Record<string, number> = {
  ankylosaurus: 81, brachiosaurus: 101, carnotaurus: 69, dilophosaurus: 60,
  pachycephalosaurus: 50, pteranodon: 54, spinosaurus: 97, stegosaurus: 77,
  therizinosaurus: 57, tyrannosaurus: 84, triceratops: 74, velociraptor: 49,
  parasaurolophus: 96,
};

/** 진짜 크기에 맞춰 줄인 그림의 배율(scripts/resize-species.py). 그림에서 손으로 잰 자리는 이만큼 줄여 쓴다. */
export const BODY_SCALE: Record<string, number> = { pachycephalosaurus: 0.88, carnotaurus: 0.92, stegosaurus: 0.87, ankylosaurus: 0.88, triceratops: 0.95, velociraptor: 0.76 };
export const bodyScale = (id: string): number => BODY_SCALE[id] ?? 1;
/** 작은 몸은 이만큼(px) 더 품 안쪽에 잡힌다. */
export const holdIn = (id: string): number => (1 - bodyScale(id)) * 200;

/** 약공격의 준비와 복귀만 압축한다. 다단 판정 간격·유효 길이·피해는 유지. */
export function quickLight(move: MoveData): MoveData {
  const s = move.script;
  if (!s?.hits?.length || move.kind !== 'light') return move;
  const first = Math.min(...s.hits.map(h => h.from));
  const last = Math.max(...s.hits.map(h => h.to));
  const lead = Math.max(4, first - 2);
  const recovery = first >= 9 ? 14 : 11;
  const frame = (f: number) => f < first ? Math.round(f * lead / first)
    : f <= last ? f - first + lead
    : last - first + lead + Math.round((f - last) * (recovery + 1) / (s.frames - last));
  return {
    ...move, startupFrames: lead, activeFrames: last - first + 1, recoveryFrames: recovery,
    script: {
      ...s, frames: frame(s.frames),
      keys: s.keys.map(k => ({ ...k, f: frame(k.f) })),
      hits: s.hits.map(h => ({ ...h, from: frame(h.from), to: frame(h.to) })),
      events: s.events?.map(e => ({ ...e, f: frame(e.f) })),
    },
  };
}
