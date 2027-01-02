import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Action } from '../input/actions';
import { EVERYONE as CHARACTERS } from '../data';
import { emptyAssets } from '../rendering/CharacterAssets';
import { GRABS, throwFrame } from './grabs';
import { Match } from './Match';
import { DAZE_FRAMES, THORN_DAMAGE, TRAITS } from './traits';

const rigs = new Map(CHARACTERS.map(({ id }) => [id, { ...emptyAssets(id),
  rig: JSON.parse(readFileSync(`public/assets/characters/${id}/rig.json`, 'utf8')) }]));

/** 두 공룡을 gap만큼 띄워 세우고, 틱마다 누를 단추를 정한다. */
function duel(a: string, b: string, gap = 0, x = 700) {
  const m = new Match('versus', [a, b], [rigs.get(a)!, rigs.get(b)!], { duel: true, impactTiming: true, random: () => 0.5 });
  m.phase = 'fight';
  m.p1.x = x;
  m.p2.x = x + m.p1.hurtFront + m.p2.hurtFront + gap;
  const last: [string[], string[]] = [[], []];
  const step = (one: Action[] = [], two: Action[] = []) => {
    const keys = [one, two];
    m.step({ isHeld: (p, k) => keys[p].includes(k), isPressed: (p, k) => keys[p].includes(k) && !last[p].includes(k) }, 1 / 60);
    last[0] = one; last[1] = two;
  };
  const gapNow = () => Math.abs(m.p2.x - m.p1.x) - m.p1.hurtFront - m.p2.hurtFront;
  return { m, a: m.p1, d: m.p2, step, gapNow, lost: () => m.p2.maxHealth - m.p2.health };
}
const light = (id: string, gap = 0, foe = 'carnotaurus') => {
  // 상대가 벽에 막히지 않게 왼쪽에서 시작한다.
  const s = duel(id, foe, gap, 480);
  s.step(['light']);
  for (let t = 0; t < 45; t++) s.step();
  return s;
};

describe('약공격 개성', () => {
  it('모든 공룡의 개성이 적혀 있고 서로 다르다', () => {
    expect(Object.keys(TRAITS).sort()).toEqual(CHARACTERS.map((c) => c.id).sort());
    for (const key of ['tag', 'light', 'grab'] as const) expect(new Set(Object.values(TRAITS).map((t) => t[key])).size).toBe(CHARACTERS.length);
  });

  it('스피노는 당기고 안킬로는 가장 멀리 민다', () => {
    const start = 60, end = Object.fromEntries(CHARACTERS.map(({ id }) => [id, light(id, start).gapNow()]));
    expect(end.spinosaurus).toBeLessThan(start);
    for (const id of Object.keys(end)) if (id !== 'ankylosaurus') expect(end.ankylosaurus, id).toBeGreaterThan(end[id]);
  });

  it('테리지노는 발톱 끝에 맞으면 더 아프다', () => {
    expect(light('therizinosaurus', 130).lost()).toBeGreaterThan(light('therizinosaurus', 0).lost());
  });

  it('스테고만 막아도 조금 아프다', () => {
    for (const { id } of CHARACTERS) {
      const s = duel(id, 'carnotaurus');
      for (let t = 0; t < 12; t++) s.step([], ['right']);
      s.step(['light'], ['right']);
      for (let t = 0; t < 30; t++) s.step([], ['right']);
      expect(s.lost(), id).toBe(id === 'stegosaurus' ? THORN_DAMAGE : 0);
    }
  });

  it('카르노는 앞을 누르면 더 멀리서 닿는다', () => {
    const at = (keys: Action[]) => { const s = duel('carnotaurus', 'tyrannosaurus', 250, 480); s.step([...keys, 'light']); for (let t = 0; t < 20; t++) s.step(); return s.lost(); };
    expect(at([])).toBe(0);
    expect(at(['right'])).toBeGreaterThan(0);
  });

  it('트리케라는 찌르는 동안 약 한 대를 버티고, 강공격에는 끊긴다', () => {
    const at = (key: Action) => {
      const s = duel('triceratops', 'dilophosaurus');
      s.m.p1.facing = 1;
      s.m.p1.meter = 0;
      let braced = false, landed = false;
      // 딜로포가 먼저 내밀어도 뒤이은 뿔은 나간다.
      s.step([], [key]);
      s.step(['light'], []);
      for (let t = 0; t < 40; t++) { s.step(); braced ||= !!s.a.attack?.braced; landed ||= s.lost() > 0; }
      return { braced, landed, hurt: s.a.health < s.a.maxHealth };
    };
    expect(at('light')).toEqual({ braced: true, landed: true, hurt: true });
    expect(at('heavy').braced).toBe(false);
  });

  it('벨로는 맞힌 뒤 뒤를 누르면 물러나고, 누르지 않으면 그대로다', () => {
    const at = (keys: Action[]) => { const s = duel('velociraptor', 'carnotaurus'); s.step(['light']); let dashed = false; for (let t = 0; t < 50; t++) { s.step(keys); dashed ||= s.a.dashFrames > 0 && !s.a.dashForward; } return dashed; };
    expect([at(['left']), at([])]).toEqual([true, false]);
  });

  it('프테라는 맞히면 떠오르고, 빗나가면 떠오르지 않는다', () => {
    const rose = (gap: number) => { const s = duel('pteranodon', 'carnotaurus', gap); s.step(['light']); let high = 0; for (let t = 0; t < 60; t++) { s.step(); high = Math.min(high, s.a.y); } expect(s.a.y).toBe(0); return high < -50; };
    expect([rose(0), rose(600)]).toEqual([true, false]);
  });

  it('딜로포는 아래를 누르고 약을 누르면 때리지 않고 금방 움직일 수 있다', () => {
    const s = duel('dilophosaurus', 'carnotaurus');
    s.step(['down', 'light']);
    expect(s.a.state).toBe('attack');
    let t = 0;
    while (s.a.state === 'attack' && t < 60) { s.step(); t++; }
    expect(t).toBeLessThan(14);
    expect(s.lost()).toBe(0);
  });

  it('파키 약약약은 어질어질하게 하지만 바로 또 걸리지는 않는다', () => {
    const s = duel('pachycephalosaurus', 'triceratops');
    let stuns = 0, stunned = 0, was = '';
    for (let t = 0; t < 200; t++) {
      s.step(t % 3 ? [] : ['light']);
      if (s.d.state === 'stun') { stunned++; if (was !== 'stun') stuns++; }
      was = s.d.state;
    }
    expect(stuns).toBe(1);
    expect(stunned).toBeLessThanOrEqual(DAZE_FRAMES + 4);
  });
});

describe('잡기 개성', () => {
  const grab = (id: string, x = 700, foe = 'carnotaurus') => {
    const s = duel(id, foe, 0, x), from = s.a.x;
    let high = 0, freed = 0, rise = 0, stunned = false;
    s.step(['grab']);
    for (let t = 1; t < 200; t++) {
      s.step();
      high = Math.min(high, s.d.y);
      if (!freed && s.a.state === 'idle') freed = t;
      if (!rise && s.d.thrown && s.d.state === 'idle') rise = t;
      stunned ||= s.d.state === 'stun';
    }
    return { ...s, damage: s.lost(), high, freed, rise, stunned, moved: s.a.x - from, flew: Math.abs(s.d.x - from) };
  };
  const all = Object.fromEntries(CHARACTERS.map(({ id }) => [id, grab(id)]));
  const top = (key: 'damage' | 'flew', id: string) => { for (const other of Object.keys(all)) if (other !== id) expect(all[id][key], other).toBeGreaterThan(all[other][key]); };

  it('티라노가 가장 아프고 벨로가 가장 빨리 끝난다', () => {
    top('damage', 'tyrannosaurus');
    for (const id of Object.keys(all)) if (id !== 'velociraptor') expect(all.velociraptor.freed, id).toBeLessThan(all[id].freed);
    expect(throwFrame(GRABS.velociraptor)).toBeLessThan(throwFrame(GRABS.tyrannosaurus));
  });

  it('프테라는 가장 높이 던지고, 파키만 어질어질하게 하고, 안킬로는 늦게 일어나게 한다', () => {
    for (const id of Object.keys(all)) {
      if (id !== 'pteranodon') expect(all.pteranodon.high, id).toBeLessThan(all[id].high);
      expect(all[id].stunned, id).toBe(id === 'pachycephalosaurus');
      if (!['ankylosaurus', 'pteranodon', 'pachycephalosaurus'].includes(id)) expect(all.ankylosaurus.rise, id).toBeGreaterThan(all[id].rise);
    }
  });

  it('카르노는 밀고 가서 벽에 부딪히면 더 아프고, 딜로포는 뒤로 사라진다', () => {
    expect(all.carnotaurus.moved).toBeGreaterThan(180);
    expect(grab('carnotaurus', 1300).damage).toBeGreaterThan(all.carnotaurus.damage);
    expect(all.dilophosaurus.moved).toBeLessThan(-200);
  });

  it('트리케라는 파키보다 멀리 뒤로 넘기고, 테리지노는 남들이 못 잡는 거리에서도 잡는다', () => {
    expect(grab('triceratops', 1400).flew).toBeGreaterThan(grab('pachycephalosaurus', 1400).flew);
    const far = (id: string) => { const s = duel(id, 'carnotaurus', 95); s.step(['grab']); for (let t = 0; t < 12; t++) s.step(); return s.d.heldBy === s.a; };
    for (const { id } of CHARACTERS) expect(far(id), id).toBe(id === 'therizinosaurus');
  });
});

describe('강공격 개성', () => {
  const heavy = (id: string, x: number, guard: Action[] = [], foe = 'carnotaurus') => {
    const s = duel(id, foe, 0, x), side = Math.sign(s.d.x - s.a.x);
    const seen = new Set<string>();
    let high = 0;
    for (let t = 0; t < 14; t++) s.step([], guard);
    s.step(['heavy'], guard);
    for (let t = 0; t < 120; t++) { s.step([], guard); seen.add(s.d.state); if (s.d.reelFrames > 0) seen.add('reel'); if (s.lost()) high = Math.min(high, s.d.y); }
    return { ...s, seen, high, crossed: Math.sign(s.d.x - s.a.x) !== side };
  };

  it('안킬로만 막기를 부수고, 맞히면 띄우지 않고 쓰러뜨린다', () => {
    for (const { id } of CHARACTERS) expect(heavy(id, 600, ['right']).seen.has('reel'), id).toBe(id === 'ankylosaurus');
    const hit = heavy('ankylosaurus', 600);
    expect([hit.seen.has('fallen'), hit.high]).toEqual([true, 0]);
    expect(heavy('triceratops', 600).high).toBeLessThan(-50);
  });

  it('파키는 벽에 부딪치게 했을 때만 어질어질하게 한다', () => {
    expect(heavy('pachycephalosaurus', 480).seen.has('stun')).toBe(false);
    expect(heavy('pachycephalosaurus', 1200).seen.has('stun')).toBe(true);
  });

  it('벨로는 뒤로 튕겨 나오고 프테라는 상대를 넘어간다', () => {
    const velo = heavy('velociraptor', 700), ptera = heavy('pteranodon', 700);
    expect([velo.crossed, ptera.crossed]).toEqual([false, true]);
    expect(velo.gapNow()).toBeGreaterThan(80);
    expect([velo.a.y, ptera.a.y]).toEqual([0, 0]);
  });
});
