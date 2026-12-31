import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { CharacterAssets } from '../rendering/CharacterAssets';
import type { RigData } from '../rendering/rig';
import { getCharacter } from '../data';
import { Match } from './Match';

/**
 * 트리케라톱스 강공격은 뿔로 받아 앞으로 날린다. 머리 위로 넘겨 뒤로 던지는 것은 잡기의 몫이다.
 */
const rig = (id: string): CharacterAssets => ({ id,
  rig: JSON.parse(readFileSync(`public/assets/characters/${id}/rig.json`, 'utf8')) as RigData });

function play(key: 'heavy' | 'grab', side: 1 | -1, x: number) {
  const m = new Match('versus', ['triceratops', 'tyrannosaurus'], [rig('triceratops'), rig('tyrannosaurus')], { duel: true, impactTiming: true });
  m.phase = 'fight';
  m.p1.resetForRound(x, side);
  m.p2.resetForRound(x + side * (m.p1.hurtFront + m.p2.hurtFront), side === 1 ? -1 : 1);
  const hits: number[] = [];
  let held = false, fell = false, inFront = true, health = m.p2.health;
  for (let t = 0; t < 130; t++) {
    m.step({ isHeld: () => false, isPressed: (p, k) => p === 0 && k === key && t === 0 }, 1 / 60);
    if (m.p2.health < health) { hits.push(health - m.p2.health); health = m.p2.health; }
    held ||= m.p2.state === 'held';
    fell ||= m.p2.state === 'fallen';
    inFront &&= (m.p2.x - m.p1.x) * side > 0;
  }
  return { hits, held, fell, inFront };
}

it.each([1, -1] as const)('강공격은 한 번 맞고 앞으로 날아가고, 잡기는 뒤로 넘긴다 (방향 %s)', (side) => {
  for (const x of [960 - side * 500, 960, 960 + side * 200]) {
    const heavy = play('heavy', side, x);
    expect(heavy.hits).toEqual([Math.round(18 * getCharacter('triceratops').damageScale)]);
    expect([heavy.held, heavy.fell, heavy.inFront]).toEqual([false, true, true]);
  }
  const grab = play('grab', side, 960);
  expect([grab.held, grab.fell, grab.inFront]).toEqual([true, true, false]);
});
