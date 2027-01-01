import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Action } from '../input/actions';
import { CHARACTERS } from '../data';
import { emptyAssets } from '../rendering/CharacterAssets';
import { FeatTally } from './FeatTally';
import { Match } from './Match';

const rigs = new Map(CHARACTERS.map(({ id }) => [id, { ...emptyAssets(id),
  rig: JSON.parse(readFileSync(`public/assets/characters/${id}/rig.json`, 'utf8')) }]));

function duel(id: string, gap = 0) {
  const m = new Match('versus', [id, 'carnotaurus'], [rigs.get(id)!, rigs.get('carnotaurus')!], { duel: true, impactTiming: true });
  m.phase = 'fight';
  m.p1.x = 700;
  m.p2.x = 700 + m.p1.hurtFront + m.p2.hurtFront + gap;
  const tally = new FeatTally(), last: [Action[], Action[]] = [[], []];
  const step = (one: Action[] = [], two: Action[] = [], ticks = 1): void => {
    for (let i = 0; i < ticks; i++) {
      const keys = [one, two];
      m.step({ isHeld: (p, k) => keys[p].includes(k), isPressed: (p, k) => keys[p].includes(k) && !last[p].includes(k) }, 1 / 60);
      last[0] = one; last[1] = two;
      for (const event of m.consumeEvents()) tally.add(event);
    }
  };
  return { m, tally, step };
}

describe.each(CHARACTERS.map((character) => character.id))('%s는 색 도전과제를 모두 해낼 수 있다', (id) => {
  it('잡아서 던지기', () => {
    const { tally, step } = duel(id);
    step(['grab']); step([], [], 170);
    expect(tally.done[0].throws).toBe(1);
  });

  it('특수기 쓰기', () => {
    const { m, tally, step } = duel(id, 60);
    m.p1.meter = 100;
    step(['special']); step([], [], 60);
    expect(tally.done[0].specials).toBe(1);
  });

  it('막기와 딱 맞춰 막기', () => {
    let perfect = 0, plain = 0;
    for (let wait = 0; wait < 24; wait++) {
      const { tally, step } = duel(id);
      step([], ['light']); step([], [], wait); step(['left'], [], 30);
      perfect = Math.max(perfect, tally.done[0].perfects ?? 0);
      plain = Math.max(plain, tally.done[0].guards ?? 0);
    }
    expect([perfect, plain]).toEqual([1, 1]);
  });
});
