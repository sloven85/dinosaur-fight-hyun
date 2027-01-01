let next: () => number = Math.random;

/** 대전 결과에 영향을 주는 뽑기는 이걸 쓴다. 둘이 이어서 할 때 양쪽이 같은 것을 뽑아야 하기 때문이다. */
export const random = (): number => next();

/** 같은 씨앗이면 같은 순서로 뽑는다. null이면 평소대로 돌아간다. */
export function seedRandom(seed: number | null): void {
  if (seed === null) { next = Math.random; return; }
  let state = seed >>> 0;
  next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
