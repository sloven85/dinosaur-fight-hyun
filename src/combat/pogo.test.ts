import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { emptyAssets } from '../rendering/CharacterAssets';
import { EVERYONE as CHARACTERS } from '../data';
import { Match } from './Match';

const rig = (id: string) => ({ ...emptyAssets(id), rig: JSON.parse(readFileSync(`public/assets/characters/${id}/rig.json`, 'utf8')) });

/** 특수기를 쓰고, 끝나자마자 강공격을 누른다. */
function play(id: string, gap: number, guard = false) {
  const m = new Match('versus', ['pachycephalosaurus', id], [rig('pachycephalosaurus'), rig(id)], { duel: true, impactTiming: true });
  m.phase = 'fight';
  m.p1.meter = 100;
  m.p1.x = 400;
  m.p2.x = 400 + m.p1.hurtFront + m.p2.hurtFront + gap;
  const seen = { special: 0, guard: 0, heavyWhileDizzy: false };
  let pressed = false;
  for (let t = 0; t < 260; t++) {
    const follow = t > 5 && !m.p1.attack && !pressed;
    if (follow) pressed = true;
    const dizzy = m.p2.state === 'stun';
    m.step({
      isPressed: (p, k) => p === 0 && ((k === 'special' && t === 0) || (k === 'heavy' && follow)),
      isHeld: (p, k) => guard && p === 1 && k === 'down',
    }, 1 / 60);
    for (const e of m.consumeEvents()) {
      if (e.type === 'guard') seen.guard++;
      if (e.type === 'hit' && !pressed) seen.special++;
      if (e.type === 'hit' && pressed && dizzy) seen.heavyWhileDizzy = true;
    }
  }
  return seen;
}

describe('파키의 쿵쿵쿵 박치기', () => {
  it.each(CHARACTERS.map((c) => c.id))('%s 머리 위에서 세 번 튀고, 어질어질한 동안 강공격이 이어진다', (id) => {
    for (const gap of [0, 300, 800]) expect(play(id, gap), `${gap}`).toMatchObject({ special: 3, heavyWhileDizzy: true });
  });
  it('막을 수 있다', () => {
    expect(play('triceratops', 300, true)).toMatchObject({ special: 0, guard: 3 });
  });
});
