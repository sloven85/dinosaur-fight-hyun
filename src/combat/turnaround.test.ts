import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { METER_ON_GUARD, METER_ON_PERFECT_GUARD, SHOVE_COST, START_METER } from '../core/constants';
import type { Action } from '../input/actions';
import { emptyAssets, type CharacterAssets } from '../rendering/CharacterAssets';
import { AIController } from '../ai/AIController';
import { Match, SHOVE_REACH, type MatchEvent } from './Match';

const assets = (id: string): CharacterAssets => ({
  ...emptyAssets(id),
  rig: JSON.parse(readFileSync(new URL(`../../public/assets/characters/${id}/rig.json`, import.meta.url), 'utf8')),
});

/** 1P 카르노가 때리고 2P 트리케라톱스가 막는다. keys(t)는 2P가 누르고 있는/새로 누른 단추. */
function setup(attack: Action = 'heavy') {
  const m = new Match('versus', ['carnotaurus', 'triceratops'], [assets('carnotaurus'), assets('triceratops')], { duel: true, impactTiming: true, specialCutin: false });
  m.phase = 'fight';
  m.p1.x = 800;
  m.p2.x = 800 + m.p1.hurtFront + m.p2.hurtFront + 4;
  m.p1.meter = 100;
  const events: MatchEvent[] = [];
  const step = (held: Action[] = [], pressed: Action[] = [], first = false) => {
    m.step({
      isHeld: (p, a) => p === 1 && held.includes(a),
      isPressed: (p, a) => (p === 0 ? first && a === attack : pressed.includes(a)),
    }, 1 / 60);
    const now = m.consumeEvents();
    events.push(...now);
    return now;
  };
  return { m, events, step };
}

/** 미리 막고 있을 때 막히는 순간(틱). */
function blockTick(attack: Action = 'heavy'): number {
  const { step } = setup(attack);
  for (let i = 0; i < 30; i++) step(['right']);
  for (let t = 0; t < 90; t++) if (step(['right'], [], t === 0).some((e) => e.type === 'guard')) return t;
  throw new Error('막히지 않음');
}

/** 막기를 blocked보다 lead틱 먼저 누른다. */
function guardLate(lead: number, attack: Action = 'heavy') {
  const s = setup(attack), at = blockTick(attack);
  for (let t = 0; t <= at; t++) s.step(t >= at - lead ? ['right'] : [], [], t === 0);
  return s;
}

describe('막으면 게이지가 찬다', () => {
  it('막은 쪽만 얻고, 여러 번 때리는 기술도 한 번만 준다', () => {
    const m = new Match('versus', ['velociraptor', 'triceratops'], [assets('velociraptor'), assets('triceratops')], { duel: true, impactTiming: true, specialCutin: false });
    m.phase = 'fight';
    m.p1.x = 800;
    m.p2.x = 800 + m.p1.hurtFront + m.p2.hurtFront + 60;
    m.p1.meter = 100;
    let blocks = 0, steps = 0;
    for (let t = -30; t < 160; t++, steps++) {
      m.step({ isHeld: (p, a) => p === 1 && a === 'down', isPressed: (p, a) => p === 0 && a === 'special' && t === 0 }, 1 / 60);
      blocks += m.consumeEvents().filter((e) => e.type === 'guard').length;
    }
    expect(blocks).toBeGreaterThan(1);
    expect(m.p2.meter).toBeGreaterThanOrEqual(START_METER + METER_ON_GUARD);
    expect(m.p2.meter).toBeLessThan(START_METER + METER_ON_GUARD + (4 * steps) / 60 + 0.1);
  });
});

describe('딱 막기', () => {
  it('맞기 직전에 막으면 피해 없이 때린 쪽이 휘청이고 게이지를 더 얻는다', () => {
    const { m, events } = guardLate(3);
    expect(events.find((e) => e.type === 'guard')?.perfect).toBe(true);
    expect(m.p1.state).toBe('hit');
    expect(m.p1.attack).toBeNull();
    expect(m.p1.health).toBe(m.p1.maxHealth);
    expect(m.p2.health).toBe(m.p2.maxHealth);
    expect(m.p2.meter).toBeGreaterThanOrEqual(START_METER + METER_ON_PERFECT_GUARD);
  });

  it('특수기도 딱 막으면 한 칸도 닳지 않는다', () => {
    const { m, events } = guardLate(3, 'special');
    expect(events.some((e) => e.perfect)).toBe(true);
    expect(m.p2.health).toBe(m.p2.maxHealth);
  });

  it('일찍부터 막고 있으면 보통 막기다', () => {
    const { m, events } = guardLate(9);
    expect(events.find((e) => e.type === 'guard')?.perfect).toBeUndefined();
    expect(m.p1.state).toBe('attack');
  });

  it('도움 설정이면 조금 일러도 딱 막기로 쳐 준다', () => {
    const at = blockTick(), s = setup();
    s.m.p2.guardAll = true;
    for (let t = 0; t <= at; t++) s.step(t >= at - 9 ? ['right'] : [], [], t === 0);
    expect(s.events.some((e) => e.perfect)).toBe(true);
  });

  it('막기를 마구 두드리면 딱 막기가 되지 않는다', () => {
    const at = blockTick(), s = setup();
    for (let t = 0; t <= at; t++) s.step(t >= at - 3 || (at - t) % 8 < 4 ? ['down'] : [], [], t === 0);
    expect(s.events.some((e) => e.type === 'guard')).toBe(true);
    expect(s.events.some((e) => e.perfect)).toBe(false);
  });

  it.each(['light', 'heavy', 'grab'] as const)('바로 %s(으)로 반격할 수 있다', (reply) => {
    const { m, step } = guardLate(3);
    let pressed = false;
    for (let t = 0; t < 90; t++) {
      const free: boolean = !pressed && !m.p2.hitstopFrames && m.p2.state !== 'guard';
      step([], free ? [reply] : []);
      pressed ||= free;
    }
    expect(m.p1.health).toBeLessThan(m.p1.maxHealth);
  });
});

describe('밀쳐내기', () => {
  /** 막은 직후 잡기 단추를 누른다. */
  function shove(meter: number) {
    const s = setup(), at = blockTick();
    for (let i = 0; i < 30; i++) s.step(['right']);
    s.m.p2.meter = meter;
    for (let t = 0; t <= at; t++) s.step(['right'], [], t === 0);
    const before = s.m.p2.meter;
    for (let t = 0; t < 5; t++) s.step(['right'], t === 0 ? ['grab'] : []);
    return { ...s, before };
  }

  it('막는 중에 잡기를 누르면 게이지 절반으로 공격을 끊고 밀어낸다', () => {
    const { m, events, step, before } = shove(60);
    expect(events.filter((e) => e.type === 'shove')).toHaveLength(1);
    expect(before - m.p2.meter).toBeGreaterThan(SHOVE_COST - 1);
    expect(m.p1.state).toBe('hit');
    for (let t = 0; t < 24; t++) step(['right']);
    expect(m.p2.x - m.p1.x - m.p1.hurtFront - m.p2.hurtFront).toBeGreaterThan(SHOVE_REACH);
    expect(m.p1.health).toBe(m.p1.maxHealth);
    expect(m.p2.health).toBe(m.p2.maxHealth);
  });

  it('게이지가 모자라면 나가지 않는다', () => {
    const { events, m, before } = shove(10);
    expect(events.some((e) => e.type === 'shove')).toBe(false);
    expect(m.p2.meter).toBeGreaterThanOrEqual(before);
  });

  it('CPU도 막은 뒤 게이지가 있으면 밀쳐낸다', () => {
    const s = setup(), ai = new AIController(1, { difficulty: 'normal', random: () => 0 });
    s.m.p2.state = 'guard';
    s.m.p2.lastGuardedAttackId = 7;
    s.m.p2.meter = 60;
    ai.update(s.m.p2, s.m.p1, 1 / 60);
    expect(ai.isPressed(1, 'grab')).toBe(true);
    ai.update(s.m.p2, s.m.p1, 1 / 60);
    expect(ai.isPressed(1, 'grab')).toBe(false);
  });
});
