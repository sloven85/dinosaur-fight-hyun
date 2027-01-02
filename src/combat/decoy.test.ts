import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { emptyAssets } from '../rendering/CharacterAssets';
import { DecoyShow } from '../rendering/pixel/Decoy';
import { EVERYONE as CHARACTERS } from '../data';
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
  const show = new DecoyShow(), seen: string[] = [], behind: boolean[] = [];
  let fakes = 0, free = 0, foeFree = 0;
  for (let t = 0; t < 200; t++) {
    step(t === 0);
    show.tick(m);
    fakes = Math.max(fakes, show.count);
    if (!free && t > 5 && !m.p1.attack) free = t;
    if (['hit', 'stun', 'guard'].includes(m.p2.state)) foeFree = t + 1;
    // 물기 직전 순간(순간이동 다음 프레임들)에 상대가 등을 보이고 있는가.
    if ([16, 40, 64].includes(m.p1.attack?.frame ?? -1) && m.p1.hitstopFrames === 0) behind.push((m.p1.x - m.p2.x) * m.p2.facing < 0);
    for (const e of m.consumeEvents()) if (e.type === 'hit' || e.type === 'guard') seen.push(e.type);
  }
  return { seen, fakes, left: show.count, behind, lead: foeFree - free };
}

describe('딜로포의 분신 페이크', () => {
  it.each(CHARACTERS.map((c) => c.id))('%s를 가까이·중간·시작 거리·구석 어디서든 세 번 문다', (id) => {
    for (const at of ['near', 'mid', 'start', 'corner'] as const) expect(play(id, at).seen, at).toEqual(['hit', 'hit', 'hit']);
  });
  it.each(CHARACTERS.map((c) => c.id))('%s가 돌아봐도 세 번 다 등 뒤에서 물고, 끝나면 먼저 움직인다', (id) => {
    for (const at of ['near', 'mid', 'start'] as const) {
      const r = play(id, at);
      expect(r.behind.length, at).toBeGreaterThanOrEqual(3);
      expect(r.behind.every(Boolean), at).toBe(true);
      expect(r.lead, at).toBeGreaterThan(15);
    }
  });
  it('가짜가 둘까지 서 있다가 모두 사라진다', () => {
    expect(play('triceratops', 'start')).toMatchObject({ fakes: 2, left: 0 });
  });
  it('아래를 누르고 있으면 막을 수 있다', () => {
    expect(play('triceratops', 'start', true).seen).toEqual(['guard', 'guard', 'guard']);
  });
});
