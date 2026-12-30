import { describe, expect, it } from 'vitest';
import type { Fighter } from '../../combat/Fighter';
import { showFor } from './Showcase';

const at = (id: string, frame: number, state = 'attack') =>
  showFor({ state, attack: { move: { id }, frame } } as unknown as Fighter);

describe('밋밋한 기술의 화면 동작', () => {
  it('딜로포는 고개를 젖혔다가 발동 프레임부터 앞으로 내지른다', () => {
    expect(at('dilophosaurus_heavy', 13)!.lean).toBeLessThan(0);
    expect(at('dilophosaurus_heavy', 14)!.lean).toBeGreaterThan(0);
    expect(at('dilophosaurus_heavy', 14)!.shift).toBeGreaterThan(at('dilophosaurus_heavy', 13)!.shift);
  });

  it('스테고는 앞발을 들었다가 골판이 나가는 18프레임에 내려찍고 뒤로 밀린다', () => {
    expect(at('stegosaurus_heavy', 17)!.lean).toBeLessThan(-0.2);
    expect(at('stegosaurus_heavy', 18)!.lean).toBeGreaterThan(0);
    expect(at('stegosaurus_heavy', 18)!.shift).toBeLessThan(at('stegosaurus_heavy', 17)!.shift);
  });

  it.each([['dilophosaurus_heavy', 58], ['stegosaurus_heavy', 44]] as const)('%s는 시작과 끝에 제자리로 돌아온다', (id, last) => {
    for (const frame of [0, last]) expect(at(id, frame)).toMatchObject({ lean: 0, shift: 0 });
  });

  it('다른 기술과 공격이 아닌 상태는 건드리지 않는다', () => {
    expect(at('velociraptor_heavy', 10)).toBeUndefined();
    expect(at('dilophosaurus_heavy', 10, 'hit')).toBeUndefined();
  });
});
