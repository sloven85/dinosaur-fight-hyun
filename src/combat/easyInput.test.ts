import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EVERYONE as CHARACTERS } from '../data';
import { emptyAssets } from '../rendering/CharacterAssets';
import { Match } from './Match';

const rig = (id: string) => ({ ...emptyAssets(id),
  rig: JSON.parse(readFileSync(`public/assets/characters/${id}/rig.json`, 'utf8')) });

/** 단추를 누르는 빠르기가 제각각이어도 기술이 나가는지. */
type Keys = Record<number, string[]>;
function run(id: string, gap: number, press: Keys, held: (t: number) => string[] = () => [], frames = 150, untouchable = 0) {
  const foe = id === 'triceratops' ? 'velociraptor' : 'triceratops';
  const m = new Match('versus', [id, foe], [rig(id), rig(foe)], { duel: true, impactTiming: true, random: () => 0.5 });
  m.phase = 'fight';
  m.p1.x = 500;
  m.p2.invulnFrames = untouchable;
  m.p2.x = 500 + m.p1.hurtFront + m.p2.hurtFront + gap;
  const moves: string[] = [];
  let id0 = 0, combo = '';
  for (let t = 0; t < frames; t++) {
    const now = press[t] ?? [];
    m.step({ isPressed: (p, k) => p === 0 && now.includes(k), isHeld: (p, k) => p === 0 && (now.includes(k) || held(t).includes(k)) }, 1 / 60);
    const a = m.p1.attack;
    if (a && a.attackId !== id0) { id0 = a.attackId; moves.push(a.move.id); }
    if ((a?.combo?.length ?? 0) > combo.length) combo = a!.combo!;
  }
  return { moves, combo };
}
const KEY = { L: 'light', H: 'heavy' } as const;

describe.each(CHARACTERS.map((c) => c.id))('%s 단추 누르기', (id) => {
  it.each(['LLL', 'LLH', 'LHL', 'LHH', 'HLL', 'HLH', 'HHL', 'HHH'])('%s: 빠르게 눌러도 천천히 눌러도 끝까지 나간다', (route) => {
    for (const every of [8, 14, 20]) {
      const press: Keys = {};
      [...route].forEach((c, i) => { press[i * every] = [KEY[c as 'L' | 'H']]; });
      expect(run(id, 10, press).combo, `${every}틱 간격`).toBe(route);
    }
  });

  it('약과 강을 조금 어긋나게 눌러도 강타가 나간다', () => {
    for (const late of [0, 3, 5]) {
      const press: Keys = late ? { 5: ['light'], [5 + late]: ['heavy'] } : { 5: ['light', 'heavy'] };
      expect(run(id, 500, press, (t) => (t >= 5 && t < 20 ? ['light', 'heavy'] : [])).moves, `${late}틱`).toContain('smash');
    }
  });

  it('헛친 뒤 회복 중에 누른 공격이 이어서 나간다', () => {
    expect(run(id, 900, { 0: ['light'], 20: ['heavy'] }).moves).toHaveLength(2);
  });

  it('아래를 누른 채 강을 누르면 띄우기가 나간다. 앞이나 뒤를 같이 눌러도 된다', () => {
    for (const side of [[], ['left'], ['right']]) {
      expect(run(id, 500, { 5: ['heavy'] }, () => ['down', ...side]).moves, side.join()).toEqual(['rise']);
    }
  });

  it('아래를 먼저 떼거나 조금 일찍 눌러도 띄우기가 나간다', () => {
    expect(run(id, 500, { 8: ['heavy'] }, (t) => (t < 4 ? ['down'] : [])).moves).toEqual(['rise']);
    // 헛친 약공격의 회복 중에 미리 누른다.
    expect(run(id, 600, { 0: ['light'], 20: ['heavy'] }, (t) => (t > 14 && t < 24 ? ['down'] : []), 150, 999).moves.at(-1)).toBe('rise');
  });

  it('아래를 누른 채 강과 약을 조금 어긋나게 눌러도 잡기가 나간다', () => {
    for (const press of [{ 5: ['heavy'], 8: ['light'] }, { 5: ['light'], 8: ['heavy'] }]) {
      expect(run(id, 500, press, (t) => (t >= 5 && t < 20 ? ['down', 'light', 'heavy'] : ['down'])).moves).toContain('grab');
    }
  });
});
