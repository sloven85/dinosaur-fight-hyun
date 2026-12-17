import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CHARACTERS } from '../data';
import { AIController } from '../ai/AIController';
import { emptyAssets } from '../rendering/CharacterAssets';
import { Match } from './Match';
import { NULL_INPUT } from './Fighter';
import { quickLight } from './duel';

const rigs = new Map(CHARACTERS.map(({ id }) => [id, { ...emptyAssets(id),
  rig: JSON.parse(readFileSync(`public/assets/characters/${id}/rig.json`, 'utf8')) }]));
const dt = 1 / 60;
function duel(a = 'tyrannosaurus', b = 'triceratops', side = 1, gap = 0) {
  const m = new Match('versus', [a, b], [rigs.get(a)!, rigs.get(b)!], { duel: true, impactTiming: true });
  m.phase = 'fight';
  const half = (m.p1.hurtFront + m.p2.hurtFront + gap) / 2;
  m.p1.x = 960 - side * half;
  m.p2.x = 960 + side * half;
  m.p1.facing = side > 0 ? 1 : -1;
  m.p2.facing = side > 0 ? -1 : 1;
  return m;
}
const press = (key: string, guard = false) => ({
  isPressed: (p: number, k: string) => !p && key === k,
  isHeld: (p: number, k: string) => guard && p === 1 && k === 'right',
});

it.each(CHARACTERS.map(c => c.id))('%s: 양방향 근접 약공격은 12종 모두에 닿는다', id => {
  for (const other of CHARACTERS) for (const side of [1, -1]) {
    const m = duel(id, other.id, side);
    const box = m.p2.hurtbox();
    expect(side === 1 ? box.left : box.right).toBe(m.p2.x - side * m.p2.hurtFront);
    const light = quickLight(m.p1.moves.light);
    expect(light.script!.hits!.map(h => h.to - h.from)).toEqual(m.p1.moves.light.script!.hits!.map(h => h.to - h.from));
    m.step(press('light'), dt);
    for (let i = 0; i < light.startupFrames - 1; i++) m.step(NULL_INPUT, dt);
    expect(m.p2.health).toBe(m.p2.maxHealth);
    for (let i = 0; i < light.activeFrames; i++) m.step(NULL_INPUT, dt);
    expect(m.p2.health, `${id} vs ${other.id} ${side}`).toBeLessThan(m.p2.maxHealth);
  }
});

it.each(['hit', 'guard', 'miss'])('%s: 명중 때만 멈춤 중 강공격 연계', mode => {
  const m = duel(undefined, undefined, 1, mode === 'miss' ? 340 : 0);
  const guard = mode === 'guard';
  for (let i = 0; i <= 4; i++) m.step(press(i === 0 ? 'light' : '', guard), dt);
  expect(m.p1.hitstopFrames).toBe(mode === 'hit' ? 5 : guard ? 3 : 0);
  m.step(press('heavy', guard), dt);
  for (let i = 0; i < 5; i++) m.step(press('', guard), dt);
  expect(m.p1.attack?.move.kind).toBe(mode === 'hit' ? 'heavy' : 'light');
  for (let i = 0; i < 200; i++) m.step(NULL_INPUT, dt);
  expect(m.p1.holding).toBeNull();
  expect(m.p2.heldBy).toBeNull();
  expect(m.p1.state).toBe('idle');
});

it('동시 약공격은 1P 우선이 아니라 양쪽 모두 명중한다', () => {
  const m = duel('tyrannosaurus', 'tyrannosaurus');
  m.step({ ...NULL_INPUT, isPressed: (_, k) => k === 'light' }, dt);
  for (let i = 0; i < 4; i++) m.step(NULL_INPUT, dt);
  expect(m.p1.health).toBeLessThan(m.p1.maxHealth);
  expect(m.p1.health).toBe(m.p2.health);
  expect(m.p1.attack).toBeNull();
  expect(m.p2.attack).toBeNull();
});

it('약공격 반격은 회복 중에 맞고 4틱의 추가 경직을 준다', () => {
  const m = duel('velociraptor', 'brachiosaurus');
  m.p2.step({ ...NULL_INPUT, isPressed: (_, k) => k === 'light' }, dt);
  m.p2.attack!.frame = 15;
  expect(m.p2.recovering).toBe(true);
  m.step(press('light'), dt);
  for (let i = 0; i < 4; i++) m.step(NULL_INPUT, dt);
  expect(m.p1.punishFrames).toBe(32);
  expect(m.p2.hitstunFrames).toBe(20);
});

it('회복 직전 점프 예약은 한 번만 소비한다', () => {
  const m = duel();
  m.p1.state = 'guard'; m.p1.guardFrames = 3;
  m.step(press('up'), dt);
  for (let i = 0; i < 3; i++) m.step(NULL_INPUT, dt);
  expect(m.p1.state).toBe('jump');
  for (let i = 0; i < 50; i++) m.step(NULL_INPUT, dt);
  expect(m.p1.state).toBe('idle');
});

it('보통 CPU는 회복 빈틈을 약공격으로 노리고, 쉬움은 기존 방어를 유지한다', () => {
  const m = duel();
  m.step(press('light'), dt);
  m.p1.attack!.frame = 15;
  for (const difficulty of ['easy', 'normal'] as const) {
    const cpu = new AIController(1, { difficulty, random: () => 0 });
    cpu.decide(m.p2, m.p1);
    expect(cpu.isPressed(1, 'light')).toBe(difficulty === 'normal');
  }
});

it('특수기는 게이지가 가득 찼을 때만 명중 연계로 소비한다', () => {
  for (const meter of [0, 100]) {
    const m = duel();
    m.p1.meter = meter;
    m.step(press('light'), dt);
    for (let i = 0; i < 4; i++) m.step(NULL_INPUT, dt);
    m.step(press('special'), dt);
    for (let i = 0; i < 5; i++) m.step(NULL_INPUT, dt);
    expect(m.p1.attack?.move.kind).toBe(meter ? 'special' : 'light');
    if (meter) expect(m.p1.meter).toBe(0);
  }
});
