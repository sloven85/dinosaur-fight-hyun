import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AIController } from '../ai/AIController';
import { emptyAssets } from '../rendering/CharacterAssets';
import { EVERYONE as CHARACTERS } from '../data';
import { COMBO_ROUTES, comboArt, comboMoves } from './combos';
import { Match } from './Match';
import { validateScript, type MoveScript } from './moveScript';

const rig = (id: string) => ({ ...emptyAssets(id),
  rig: JSON.parse(readFileSync(`public/assets/characters/${id}/rig.json`, 'utf8')) });
const FIGHTERS = CHARACTERS.map((c) => c.id);
const KEY: Record<string, string> = { L: 'light', H: 'heavy', S: 'special' };

function setup(id: string, x = 760) {
  const m = new Match('versus', [id, 'triceratops'], [rig(id), rig('triceratops')], { duel: true, impactTiming: true });
  m.phase = 'fight';
  m.p1.x = x;
  m.p2.x = x + m.p1.hurtFront + m.p2.hurtFront;
  return m;
}

/** 앞 공격이 나간 뒤 3프레임째에 다음 단추를 눌러 둔다. guardFrom단부터는 상대가 막는다. */
function play(m: Match, route: string, { guardFrom = 9, frames = 220 } = {}) {
  const seen: number[] = [], hits: number[] = [];
  let next = 0, best = 0, steps = 0;
  for (let t = 0; t < frames && m.phase === 'fight'; t++) {
    const a = m.p1.attack;
    const now = next === 0 ? t === 0 : next < route.length && seen.length === next && a?.frame === 3 && !m.p1.hitstopFrames;
    const key = now ? KEY[route[next++]] : '';
    m.step({ isPressed: (p, k) => p === 0 && k === key, isHeld: (p, k) => p === 1 && k === 'down' && seen.length >= guardFrom }, 1 / 60);
    if (m.p1.attack && !seen.includes(m.p1.attack.attackId)) { seen.push(m.p1.attack.attackId); hits.push(0); }
    for (const e of m.consumeEvents()) if ((e.type === 'hit' || e.grip === 'catch') && e.player === 1) hits[hits.length - 1]++;
    best = Math.max(best, m.p1.comboHits);
    steps = Math.max(steps, m.p1.attack?.combo?.length ?? 0);
  }
  return { hits, best, steps, damage: m.p2.maxHealth - m.p2.health };
}

describe.each(FIGHTERS)('%s 연속기', (id) => {
  it('모든 조합의 데이터가 올바르고 그림이 있다', () => {
    const m = setup(id);
    const set = comboMoves(id, m.p1.moves, m.p1.hurtFront, m.p1.bodyFront);
    for (const route of COMBO_ROUTES) {
      expect(validateScript(route, set[route].script!)).toEqual([]);
      expect(comboArt(set[route].id)!.poses).toHaveLength(8);
      expect(Math.max(...set[route].script!.events?.map((e) => e.f) ?? [0])).toBeLessThan(set[route].script!.frames);
    }
    expect(new Set(COMBO_ROUTES.map((r) => set[r].name)).size).toBe(COMBO_ROUTES.length);
  });

  it.each(['LLL', 'LLH', 'LHL', 'LHH', 'HLL', 'HLH', 'HHL', 'HHH'])('%s가 화면 가운데와 벽에서 끝까지 이어진다', (route) => {
    for (const x of [760, 1220]) {
      const { hits, best } = play(setup(id, x), route);
      expect(hits).toHaveLength(3);
      expect(Math.min(...hits)).toBeGreaterThan(0);
      expect(best).toBeGreaterThanOrEqual(3);
    }
  });

  it('게이지가 차면 3단째를 특수기로 끝내고, 없으면 나가지 않는다', () => {
    const full = setup(id);
    full.p1.meter = 100;
    expect(play(full, 'LLS').hits).toHaveLength(3);
    const empty = setup(id);
    empty.p1.meter = 0;
    expect(play(empty, 'LLS').hits).toHaveLength(2);
  });

  it('막히면 이어지지 않고, 강강강의 마지막 타는 막을 수 있다', () => {
    // 미리 누른 약공격이 새로 나가는 것은 괜찮지만 2단으로 이어지면 안 된다.
    const blocked = play(setup(id), 'LLL', { guardFrom: 0 });
    expect([blocked.steps, Math.max(...blocked.hits)]).toEqual([1, 0]);
    const open = play(setup(id), 'HHH'), guarded = play(setup(id), 'HHH', { guardFrom: 3 });
    expect(guarded.hits).toHaveLength(3);
    expect(guarded.hits[2]).toBe(0);
    expect(guarded.damage).toBeLessThan(open.damage);
  });

  it('구석에서 끝낸 뒤에는 거리가 벌어지고 보호 무적이 걸린다', () => {
    const m = setup(id, 1220);
    let protectedAfter = false;
    const step = m.step.bind(m);
    m.step = (input, dt) => { step(input, dt); protectedAfter ||= m.p2.invulnFrames > 0; };
    play(m, 'LLL', { frames: 60 });
    expect(protectedAfter).toBe(true);
    expect(Math.abs(m.p1.x - m.p2.x)).toBeGreaterThan(m.p1.hurtFront + m.p2.hurtFront);
  });
});

/** 이름에 이 말이 들어가면 실제로 그렇게 움직여야 한다. */
const PROMISES: [RegExp, string, (s: MoveScript, route: string) => boolean][] = [
  [/콩콩|콕콕|쿵쿵|잇달아|물어 올려/, '두 번 때린다', (s) => s.hits!.length === 2],
  [/날아|날려|날기|폴짝|솟|뛰어올라|공중|하늘에서|뒤로 뛰기/, '몸이 뜬다', (s) => Math.min(...s.keys.map((k) => k.y ?? 0)) <= -60],
  [/빠지기|물러나|뒤로 뛰기|튕겨 나가기/, '뒤로 물러난다', (s) => s.keys.at(-1)!.x! < 0],
  [/돌려차기|회전|회오리|뒤로 돌아/, '몸을 돌린다', (s) => s.keys.some((k) => k.face === -1)],
  [/올려|올리기|띄우기/, '상대가 뜬다', (s, route) => route.length < 3 || s.hits!.at(-1)!.launch!.vy < -700],
  [/밀어내기|밀치기|밀기|바람$/, '멀리 밀린다', (s, route) => route.length < 3 || !!s.hits!.at(-1)!.launch || s.hits!.at(-1)!.knockback >= 180],
  [/넘기기|내팽개치기/, '상대가 넘어진다', (s) => !!s.hits!.at(-1)!.knockdown],
];

it.each(FIGHTERS)('%s의 연속기는 이름대로 움직인다', (id) => {
  const m = setup(id), set = comboMoves(id, m.p1.moves, m.p1.hurtFront, m.p1.bodyFront);
  for (const route of COMBO_ROUTES) for (const [word, does, keeps] of PROMISES) {
    if (word.test(set[route].name)) expect(keeps(set[route].script!, route), `${route} ${set[route].name}: ${does}`).toBe(true);
  }
});

it('두 번 때리는 연속기는 둘째 타까지 맞은 뒤에 다음 단으로 이어진다', () => {
  expect(play(setup('pachycephalosaurus'), 'LLL').hits).toEqual([1, 2, 1]);
  expect(play(setup('pteranodon'), 'HLL').hits).toEqual([1, 2, 1]);
  expect(play(setup('tyrannosaurus'), 'HLH').hits.slice(1)).toEqual([1, 2]);
});

it('첫 강공격만 맞히면 원래대로 넘어뜨리거나 띄운다', () => {
  for (const id of ['velociraptor', 'ankylosaurus']) {
    const m = setup(id);
    let fell = false;
    for (let t = 0; t < 120; t++) {
      m.step({ isHeld: () => false, isPressed: (p, k) => p === 0 && k === 'heavy' && t === 0 }, 1 / 60);
      fell ||= m.p2.state === 'fallen';
    }
    expect(fell).toBe(true);
  }
});

it('CPU는 맞힌 공격마다 한 번만 정하고, 보통이 쉬움보다 자주 잇는다', () => {
  const pressed = (difficulty: 'easy' | 'normal', roll: number) => {
    const m = setup('velociraptor');
    const ai = new AIController(0, { difficulty, random: () => roll });
    m.step({ isHeld: () => false, isPressed: (p, k) => p === 0 && k === 'light' }, 1 / 60);
    for (let t = 0; t < 20 && !m.p1.comboOptions.length; t++) m.step({ isHeld: () => false, isPressed: () => false }, 1 / 60);
    expect(m.p1.comboOptions).toEqual(['light', 'heavy']);
    ai.update(m.p1, m.p2, 1 / 1e6);
    const first = ['light', 'heavy'].some((k) => ai.isPressed(0, k as 'light'));
    ai.update(m.p1, m.p2, 1 / 1e6);
    expect(['light', 'heavy'].some((k) => ai.isPressed(0, k as 'light'))).toBe(false);
    return first;
  };
  expect(pressed('normal', 0.4)).toBe(true);
  expect(pressed('easy', 0.4)).toBe(false);
  expect(pressed('easy', 0.1)).toBe(true);
});

it('CPU는 강강강의 틈에서 확률에 따라 막는다', () => {
  const damage = (roll: number) => {
    const m = setup('ankylosaurus');
    const ai = new AIController(1, { difficulty: 'normal', random: () => roll });
    const seen = new Set<number>();
    let before = 0;
    for (let t = 0; t < 160; t++) {
      if (m.p1.attack?.combo === 'HHH' && !before) before = m.p2.health;
      if (before) ai.update(m.p2, m.p1, 1 / 60);
      const press = t === 0 || (seen.size < 3 && m.p1.attack?.frame === 3);
      m.step({ isHeld: (p, k) => p === 1 && ai.isHeld(1, k), isPressed: (p, k) => p === 0 && k === 'heavy' && press }, 1 / 60);
      if (m.p1.attack) seen.add(m.p1.attack.attackId);
    }
    return before - m.p2.health;
  };
  expect(damage(0.4)).toBe(0);
  expect(damage(0.9)).toBeGreaterThan(0);
});

it('이어 맞을수록 덜 아프고, 정신을 차리면 다시 제대로 아프다', () => {
  const m = setup('tyrannosaurus');
  const hurt: number[] = [];
  const bite = (wait: number): void => {
    const before = m.p2.health;
    m.p2.state = 'hit';
    (m as unknown as { applyHit(hit: object): void }).applyHit({ attacker: m.p1, defender: m.p2, move: { ...m.p1.moves.heavy, damage: 50 }, guarded: false });
    hurt.push(before - m.p2.health);
    m.p1.attack = null;
    for (let t = 0; t < wait; t++) m.step({ isPressed: () => false, isHeld: () => false }, 1 / 60);
  };
  const next = (id: number): void => { m.p1.attack = { attackId: id, move: m.p1.moves.heavy } as never; };
  next(1); bite(0);
  next(2); bite(0);
  next(3); bite(150);
  m.p2.invulnFrames = 0;
  next(4); bite(0);
  expect(hurt[0]).toBeGreaterThan(hurt[1]);
  expect(hurt[1]).toBeGreaterThan(hurt[2]);
  expect(hurt[3]).toBe(hurt[0]);
});
