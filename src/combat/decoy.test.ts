import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { emptyAssets } from '../rendering/CharacterAssets';
import { DecoyShow } from '../rendering/pixel/Decoy';
import { CHARACTERS } from '../data';
import { Match } from './Match';

const rig = (id: string) => ({ ...emptyAssets(id), rig: JSON.parse(readFileSync(`public/assets/characters/${id}/rig.json`, 'utf8')) });

function play(id: string, at: 'near' | 'mid' | 'start' | 'corner', guard = false) {
  const m = new Match('versus', ['dilophosaurus', id], [rig('dilophosaurus'), rig(id)], { duel: true, impactTiming: true });
  const step = (special = false) => m.step({ isPressed: (p, k) => special && p === 0 && k === 'special', isHeld: (p, k) => guard && p === 1 && k === 'down' }, 1 / 60);
  m.phase = 'fight';
  m.p1.meter = 100;
  const touch = m.p1.hurtFront + m.p2.hurtFront;
  m.p1.x = 477;
  m.p2.x = { near: 477 + touch, mid: 1100, start: 1443, corner: 1800 }[at];
  if (at === 'corner') { step(); m.p1.x = m.p2.x - touch - 40; }
  const show = new DecoyShow(), seen: string[] = [];
  let fakes = 0, foeFacing = 0;
  for (let t = 0; t < 130; t++) {
    step(t === 0);
    show.tick(m);
    fakes = Math.max(fakes, show.count);
    if (m.p1.attack?.frame === 18) foeFacing = m.p2.facing;
    for (const e of m.consumeEvents()) if (e.type === 'hit' || e.type === 'guard') seen.push(e.type);
  }
  return { seen, fakes, left: show.count, foeFacing };
}

describe('딜로포의 분신 페이크', () => {
  it.each(CHARACTERS.map((c) => c.id))('%s에게 가까이·중간·시작 거리·구석 어디서든 닿는다', (id) => {
    for (const at of ['near', 'mid', 'start', 'corner'] as const) expect(play(id, at).seen, at).toContain('hit');
  });
  it('가짜가 하나 남았다가 사라지고, 상대는 물릴 때까지 가짜 쪽을 본다', () => {
    expect(play('triceratops', 'start')).toMatchObject({ fakes: 1, left: 0, foeFacing: -1 });
  });
  it('아래를 누르고 있으면 막을 수 있다', () => {
    const { seen } = play('triceratops', 'start', true);
    expect(seen).toContain('guard');
    expect(seen).not.toContain('hit');
  });
});
