import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { emptyAssets } from '../rendering/CharacterAssets';
import { EVERYONE as CHARACTERS } from '../data';
import { airArt } from './air';
import { ROUTE_DAMAGE } from './combos';
import { Match } from './Match';

const rig = (id: string) => ({ ...emptyAssets(id),
  rig: JSON.parse(readFileSync(`public/assets/characters/${id}/rig.json`, 'utf8')) });
const KEY: Record<string, string> = { L: 'light', H: 'heavy', S: 'special', R: 'heavy' };

function setup(id: string, other = 'triceratops', x = 760) {
  const m = new Match('versus', [id, other], [rig(id), rig(other)], { duel: true, impactTiming: true, specialCutin: false });
  m.phase = 'fight';
  m.p1.x = x;
  m.p2.x = x + m.p1.hurtFront + m.p2.hurtFront + 20;
  m.p1.meter = 100;
  return m;
}

/** 이을 수 있게 되고 late프레임 뒤에 다음 단추를 누른다. 상대는 첫 타 뒤로 계속 막으려 한다. */
function play(m: Match, route: string, late = 0, frames = 260) {
  let next = 0, wait = 0;
  const hits = new Map<number, number>();
  for (let t = 0; t < frames && m.phase === 'fight'; t++) {
    let key = '';
    if (t === 0) key = KEY[route[next++]];
    else if (next < route.length && m.p1.comboOptions.includes(KEY[route[next]] as 'light') && !m.p1.hitstopFrames && ++wait > late) {
      key = KEY[route[next++]];
      wait = 0;
    }
    m.step({ isPressed: (p, k) => p === 0 && k === key,
      isHeld: (p, k) => (p === 0 && k === 'down' && route[0] === 'R' && t < 3) || (p === 1 && k === 'down' && next > 1) }, 1 / 60);
    for (const e of m.consumeEvents()) if (e.type === 'hit' && e.player === 1 && m.p1.attack) hits.set(m.p1.attack.attackId, (hits.get(m.p1.attack.attackId) ?? 0) + 1);
    if (next >= route.length && m.p1.canAct() && !m.p1['comboQueue'].length && !m.projectiles.length) break;
  }
  return { linked: hits.size, damage: m.p2.maxHealth - m.p2.health };
}

describe.each(CHARACTERS.map((c) => c.id))('%s', (id) => {
  it.each(['RH', 'RL', 'RLH', 'RLLH', 'RS', 'RLS', 'RLLS'])('띄운 뒤 %s: 바로 눌러도 늦게 눌러도 이어진다', (route) => {
    for (const late of [0, 8]) for (const other of ['velociraptor', 'brachiosaurus']) {
      expect(play(setup(id, other), route, late).linked, `${other} ${late}`).toBe(route.length);
    }
  });

  it.each(['LS', 'HS', 'LLS', 'LHS', 'HLS', 'HHS'])('%s: 앞 공격을 맞혔으면 특수기를 막을 수 없다', (route) => {
    for (const other of ['velociraptor', 'brachiosaurus']) expect(play(setup(id, other), route).linked, other).toBe(route.length);
  });

  it('특수기가 나오기 전에 끊기면 게이지를 반 돌려주고, 맞힌 뒤에는 돌려주지 않는다', () => {
    const m = setup(id);
    for (let t = 0; t < 6; t++) m.step({ isHeld: () => false, isPressed: (p, k) => p === 0 && k === 'special' && t === 0 }, 1 / 60);
    expect(m.p1.attack?.move.kind).toBe('special');
    const left = m.p1.meter;
    m.p1.refundSpecial();
    expect(m.p1.meter).toBe(left + 50);
    expect(m.p1.refundFrames).toBeGreaterThan(0);
    m.p1.attack!.contacted = true;
    m.p1.refundSpecial();
    expect(m.p1.meter).toBe(left + 50);
  });

  it('공중 공격마다 그림이 있다', () => {
    for (const route of ['RL', 'RH']) expect(airArt(`${id}_${route}`)!.poses).toHaveLength(8);
  });
});

it('많이 이을수록 아프고, 강강강이 가장 아프다', () => {
  for (const [route, damage] of Object.entries(ROUTE_DAMAGE)) {
    if (route.length > 1) expect(damage, route).toBeGreaterThan(ROUTE_DAMAGE[route.slice(0, -1)]);
    if (route !== 'HHH') expect(damage, route).toBeLessThan(ROUTE_DAMAGE.HHH);
  }
});

it('쳐올리기는 두 번까지이고 세 번째 약은 마무리가 된다', () => {
  const m = setup('velociraptor');
  expect(play(m, 'RLLL').linked).toBe(4);
  expect(m.p1.juggle).toBe('');
});

it('특수기를 쓰다 맞으면 게이지가 반 돌아온다', () => {
  const m = setup('spinosaurus');
  for (let t = 0; t < 40; t++) {
    m.step({ isHeld: () => false, isPressed: (p, k) => t === 0 && p === 0 && k === 'special' || t === 1 && p === 1 && k === 'light' }, 1 / 60);
  }
  expect(m.p1.state).not.toBe('attack');
  expect(m.p1.meter).toBeGreaterThanOrEqual(50);
});

it('마무리로 높이 날아간 상대는 땅에 닿을 때까지 더 맞지 않는다', () => {
  const m = setup('triceratops');
  play(m, 'RH');
  expect(m.p2.invulnFrames).toBeGreaterThan(0);
  const health = m.p2.health;
  for (let t = 0; t < 60 && m.p2.state === 'hit'; t++) {
    m.step({ isHeld: (p, k) => p === 0 && k === 'down', isPressed: (p, k) => p === 0 && k === 'heavy' && t % 2 === 0 }, 1 / 60);
  }
  expect(m.p2.health).toBe(health);
});
