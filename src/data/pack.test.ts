import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AUDIO_TRACKS, SPECIES_VOICE } from '../audio/tracks';
import { Match, type MatchEvent } from '../combat/Match';
import { airArt } from '../combat/air';
import { COMBO_ROUTES, comboArt } from '../combat/combos';
import { GRAB_BEATS } from '../rendering/pixel/GrabMotion';
import { emptyAssets } from '../rendering/CharacterAssets';
import { FACE_INKS } from '../rendering/pixel/PixelScreens';
import { SPRITE_STATES, parseSpriteManifest } from '../rendering/pixel/SpeciesSprite';
import { CHARACTERS, PACK, PACK_ART, findCharacter, packOpen } from './index';
import { SHORT_NAMES } from './story';

const PARA = 'parasaurolophus';
const rig = (id: string) => ({ ...emptyAssets(id), rig: JSON.parse(readFileSync(`public/assets/characters/${id}/rig.json`, 'utf8')) });

describe('확장팩', () => {
  it('주소에 ?pack=1이 없으면 공룡은 원래 열둘뿐이다', () => {
    expect(packOpen).toBe(false);
    expect(CHARACTERS).toHaveLength(12);
    expect(CHARACTERS.some(({ id }) => PACK.some((one) => one.id === id))).toBe(false);
    const index = JSON.parse(readFileSync('dev-art/species/index.json', 'utf8')) as { species: Record<string, unknown> };
    for (const folder of Object.keys(PACK_ART)) expect(index.species[folder]).toBeUndefined();
  });

  it.each(Object.entries(PACK_ART))('%s: 그림·이름·소리가 모두 있고, 기술이 없는 그림을 가리키지 않는다', (folder, { character: id }) => {
    const home = `dev-art/species/${folder}/`, manifest = parseSpriteManifest(JSON.parse(readFileSync(`${home}duel.json`, 'utf8')));
    expect([existsSync(`${home}duel.png`), existsSync(`${home}duel_p2.png`)]).toEqual([true, true]);
    for (const state of SPRITE_STATES) expect(manifest.clips[state].frames.length, state).toBeGreaterThan(0);
    const one = findCharacter(id)!, used = [
      ...COMBO_ROUTES.flatMap((route) => { const art = comboArt(`${id}_${route}`)!; return [...art.poses, ...art.windup ?? []]; }),
      ...['RL', 'RH'].flatMap((route) => { const art = airArt(`${id}_${route}`)!; return [...art.poses, ...art.windup ?? []]; }),
      ...GRAB_BEATS[id].map((beat) => beat.f as number),
    ];
    expect(used.filter((frame) => !manifest.frames[frame])).toEqual([]);
    expect(manifest.frames[manifest.clips.idle.frames[0]].h * 4).toBe(one.artHeight);
    expect([SHORT_NAMES[id], FACE_INKS[id]].every(Boolean)).toBe(true);
    const voice = AUDIO_TRACKS.find((track) => track.id === SPECIES_VOICE[id]);
    expect(existsSync(`public/${voice?.path}`)).toBe(true);
  });
});

/** 파라가 상대와 떨어져 메아리 울음을 쓴다. foe는 상대가 그 틱에 누르고 있는 단추. */
function call(x: number, gap: number, foe: (tick: number, m: Match) => string[] = () => [], other = 'carnotaurus', ticks = 260) {
  const m = new Match('versus', [PARA, other], [rig(PARA), rig(other)], { duel: true, impactTiming: true });
  m.phase = 'fight';
  m.p1.x = x;
  m.p2.x = x + m.p1.hurtFront + m.p2.hurtFront + gap;
  m.p1.meter = 100;
  const log: (MatchEvent & { t: number })[] = [], facing: number[] = [];
  let last: string[] = [];
  for (let t = 0; t < ticks; t++) {
    const keys = foe(t, m);
    m.step({ isHeld: (p, k) => p === 1 && keys.includes(k), isPressed: (p, k) => (p === 0 ? t === 1 && k === 'special' : keys.includes(k) && !last.includes(k)) }, 1 / 60);
    last = keys;
    for (const event of m.consumeEvents()) log.push({ ...event, t });
    for (const shot of m.projectiles) if (shot.spec.wave === 'echo') facing.push(shot.facing);
  }
  const of = (type: string) => log.filter((event) => event.type === type);
  return { m, hits: of('hit'), guards: of('guard'), stuns: of('stun'), walls: log.filter((event) => event.fx === 'echo'), facing, lost: m.p2.maxHealth - m.p2.health };
}

describe('메아리 울음', () => {
  it('나가며 한 번, 벽에 한 번 튕겨 돌아오며 또 한 번 맞고 그때 어질어질하다', () => {
    for (const gap of [60, 500]) {
      const { hits, walls, stuns, facing } = call(500, gap);
      expect([hits.length, walls.length, stuns.length]).toEqual([2, 1, 1]);
      expect(hits[0].t).toBeLessThan(walls[0].t);
      expect(hits[1].t).toBeGreaterThanOrEqual(walls[0].t);
      expect(stuns[0].t).toBe(hits[1].t);
      expect(new Set(facing)).toEqual(new Set([-1]));
    }
  });

  it.each(CHARACTERS.map((one) => one.id))('%s도 낮게 돌아오는 메아리를 뛰어넘을 수 있다', (id) => {
    const { hits, guards, walls } = call(400, 60, (_t, m) => {
      const echo = m.projectiles.find(({ spec, spent }) => spec.wave === 'echo' && !spent);
      if (!echo) return ['right'];
      // 발은 161까지 뜬다. 메아리는 눈으로 봐도 넘을 수 있게 그보다 훨씬 낮고 바닥에 붙어 있다.
      expect([echo.spec.h < 110, echo.y + echo.spec.h / 2]).toEqual([true, 0]);
      return m.p2.onGround && echo.x - m.p2.hurtbox().right < 160 ? ['up'] : [];
    }, id);
    expect(walls).toHaveLength(1);
    expect([guards.length, hits.length]).toEqual([1, 0]);
  });

  it('나가는 울음은 커서 뛰어도 맞는다', () => {
    const { hits } = call(400, 200, (_t, m) => (m.p2.onGround && m.p1.attack?.frame === 16 ? ['up'] : []));
    expect(hits[0]?.y).toBeLessThan(0);
    expect(hits.length).toBeGreaterThan(0);
  });

  it('나가는 울음은 막을 수 있지만, 등 뒤에서 돌아오는 메아리는 막을 수 없다', () => {
    const { hits, guards, stuns } = call(500, 500, () => ['right']);
    expect([guards.length, hits.length, stuns.length]).toEqual([1, 1, 1]);
    expect(guards[0].t).toBeLessThan(hits[0].t);
  });

  it('메아리에 맞으면 파라 쪽으로 밀려오고, 파라는 제자리에 있다', () => {
    const after = call(500, 500), before = call(500, 500, undefined, 'carnotaurus', after.stuns[0].t);
    expect(before.stuns).toHaveLength(0);
    expect(after.m.p1.x).toBeCloseTo(before.m.p1.x, 0);
    expect(before.m.p2.x - after.m.p2.x).toBeGreaterThan(150);
  });
});

describe('발라당 뒤집기', () => {
  it.each(CHARACTERS.map((one) => one.id))('%s를 등 뒤로 넘기지 않고 바로 앞에 눕힌다', (id) => {
    const m = new Match('versus', [PARA, id], [rig(PARA), rig(id)], { duel: true, impactTiming: true });
    m.phase = 'fight';
    m.p1.x = 800;
    m.p2.x = 800 + m.p1.hurtFront + m.p2.hurtFront + 10;
    let held = false, fallen = false;
    for (let t = 0; t < 150; t++) {
      m.step({ isHeld: () => false, isPressed: (p, k) => p === 0 && t === 1 && k === 'grab' }, 1 / 60);
      held ||= m.p2.heldBy === m.p1;
      fallen ||= m.p2.state === 'fallen';
      expect(m.p2.x).toBeGreaterThan(m.p1.x);
    }
    expect([held, fallen]).toEqual([true, true]);
  });
});
