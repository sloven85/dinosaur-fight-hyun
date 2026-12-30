import { describe, expect, it } from 'vitest';
import { EffectSystem } from './effects';

/** 재현 가능한 가짜 난수원. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

describe('화면 연출 (프롬프트 6)', () => {
  it('먼지 파티클이 생기고 수명이 끝나면 모두 사라진다', () => {
    const effects = new EffectSystem(seeded(1));
    effects.spawnDust(100, 200);
    expect(effects.count).toBeGreaterThan(0);

    for (let i = 0; i < 120; i++) effects.update(1 / 60);
    expect(effects.count).toBe(0);
  });

  it('KO 별 연출을 따로 만들 수 있다', () => {
    const effects = new EffectSystem(seeded(4));
    effects.spawnStars(500, 300, 7);
    expect(effects.count).toBe(7);
  });

  it('연출은 체력·피해 상태를 갖지 않는다(전투에 영향 없음)', () => {
    const effects = new EffectSystem(seeded(5));
    effects.spawnDust(10, 20);
    expect('health' in effects).toBe(false);
    expect('damage' in effects).toBe(false);
  });

  it('파티클이 상한을 넘지 않는다', () => {
    const effects = new EffectSystem(seeded(6));
    for (let i = 0; i < 200; i++) effects.spawnDust(0, 0, 10, 1);
    expect(effects.count).toBeLessThanOrEqual(420);
  });

  it('clear는 모든 연출을 지운다', () => {
    const effects = new EffectSystem(seeded(7));
    effects.spawnDust(0, 0);
    effects.clear();
    expect(effects.count).toBe(0);
  });
});
