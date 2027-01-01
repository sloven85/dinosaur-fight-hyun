import { afterEach, expect, it } from 'vitest';
import { random, seedRandom } from './random';

afterEach(() => seedRandom(null));

it('같은 씨앗이면 같은 순서로 고르게 뽑는다', () => {
  const draw = (seed: number): number[] => { seedRandom(seed); return Array.from({ length: 200 }, random); };
  expect(draw(7)).toEqual(draw(7));
  expect(draw(7)).not.toEqual(draw(8));
  const all = draw(4_000_000_000);
  expect(Math.min(...all)).toBeLessThan(0.1);
  expect(Math.max(...all)).toBeGreaterThan(0.9);
  expect(all.every((one) => one >= 0 && one < 1)).toBe(true);
});
