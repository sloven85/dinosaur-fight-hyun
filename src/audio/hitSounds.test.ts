import { describe, expect, it } from 'vitest';
import { COMBO_ROUTES } from '../combat/combos';
import { EVERYONE as CHARACTERS } from '../data';
import { moveSound } from './hitSounds';
import { trackById } from './tracks';

const sound = (attackerId: string, move: string, kind: 'light' | 'heavy' | 'special', again = false) =>
  moveSound({ attackerId, moveId: `${attackerId}_${move}`, kind }, again)?.id;

describe('동작에 맞는 소리', () => {
  it('물기·할퀴기·꼬리치기가 저마다 다른 소리를 낸다', () => {
    expect(sound('tyrannosaurus', 'light', 'light')).toBe('move_bite');
    expect(sound('tyrannosaurus', 'heavy', 'heavy')).toBe('move_bite_big');
    expect(sound('tyrannosaurus', 'heavy', 'light')).toBe('move_bite_big');
    expect(sound('spinosaurus', 'heavy', 'light')).toBe('move_tail');
    expect(sound('velociraptor', 'LH', 'heavy')).toBe('move_claw_big');
    expect(sound('ankylosaurus', 'LLH', 'heavy')).toBe('move_tail');
    expect(sound('triceratops', 'LL', 'light')).toBe('move_stab');
    expect(sound('brachiosaurus', 'HHH', 'heavy')).toBe('move_stomp');
  });
  it('한 기술이 잇달아 때리면 작은 소리로 바뀌고, 날아간 것은 공통 타격음을 쓴다', () => {
    expect(sound('tyrannosaurus', 'heavy', 'heavy', true)).toBe('move_bite');
    expect(moveSound({ attackerId: 'stegosaurus', kind: 'heavy' })).toBeUndefined();
    expect(moveSound({ attackerId: 'brachiosaurus', kind: 'heavy' })?.id).toBe('move_stomp');
  });
  it('모든 공룡의 모든 연속기에 실제로 있는 소리가 이어져 있다', () => {
    for (const { id } of CHARACTERS) {
      const all = COMBO_ROUTES.map((route) => sound(id, route, 'light'));
      expect(all).toHaveLength(COMBO_ROUTES.length);
      for (const one of all) if (one) expect(trackById(one)?.path, `${id} ${one}`).toMatch(/move_/);
      expect(all.filter((one) => !one).length, id).toBeLessThanOrEqual(1);
    }
  });
});
