import { describe, expect, it } from 'vitest';
import { CHARACTERS, getStage } from '.';
import { DEX } from './dex';
import { RIVALS, SKINS, resolveLooks, skinColor, type Feat } from './skins';
import { ProgressStore } from '../core/progress';

const memory = () => {
  const kept = new Map<string, string>();
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } };
};

describe('공룡 색', () => {
  it('같은 공룡에 같은 색이면 2P만 달라지고, 다르면 고른 그대로다', () => {
    expect(resolveLooks(['a', 'b'], ['base', 'base'])).toEqual([false, false]);
    expect(resolveLooks(['a', 'a'], ['base', 'base'])).toEqual([false, true]);
    expect(resolveLooks(['a', 'a'], ['pink', 'pink'])).toEqual(['pink', false]);
    expect(resolveLooks(['a', 'a'], ['pink', 'base'])).toEqual(['pink', false]);
    expect(resolveLooks(['a', 'b'], ['pink', 'pink'])).toEqual(['pink', 'pink']);
  });

  it('윤곽선·흰 눈·크림색 배는 어느 공룡, 어느 색에서도 그대로다', () => {
    for (const { id } of CHARACTERS) for (const skin of SKINS) {
      for (const [r, g, b] of [[20, 8, 10], [255, 255, 255], [252, 222, 178]]) {
        expect(skinColor(id, skin.id, r, g, b), `${id} ${skin.id}`).toBe((r << 16) | (g << 8) | b);
      }
    }
  });

  it('몸 색은 바뀌고, 밝은 데가 어두운 데보다 어두워지지 않는다', () => {
    const light = (c: number): number => 0.3 * (c >> 16) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255);
    for (const skin of SKINS) {
      if (skin.id === 'base') continue;
      const [dark, mid, bright] = [[40, 74, 8], [110, 150, 20], [150, 200, 40]].map(([r, g, b]) => skinColor('tyrannosaurus', skin.id, r, g, b));
      expect(mid).not.toBe((110 << 16) | (150 << 8) | 20);
      expect(light(dark)).toBeLessThan(light(mid));
      expect(light(mid)).toBeLessThanOrEqual(light(bright));
    }
  });
});

describe('색 도전과제', () => {
  it('고향 경기장은 모두 스토리로 열 수 있는 곳이다', () => {
    for (const { id } of CHARACTERS) expect(getStage(DEX[id].stage).hidden, id).toBeFalsy();
  });

  it('라이벌은 열두 마리가 모두 둘씩 짝이다', () => {
    for (const { id } of CHARACTERS) expect([RIVALS[id] !== id, RIVALS[RIVALS[id]]]).toEqual([true, id]);
  });

  it('그 공룡으로 해낸 만큼 그 공룡의 색이 열리고, 열릴 때 한 번만 알린다', () => {
    const storage = memory(), progress = new ProgressStore(storage), hero = 'tyrannosaurus';
    expect([...progress.skins(hero)]).toEqual(['base']);
    const fight = (foe: string, done: Partial<Record<Feat, number>> = {}): string[] => {
      progress.recordFight(hero, foe, { plays: 1, ...done });
      const told: string[] = [];
      for (let news = progress.takeNews(); news; news = progress.takeNews()) told.push(news.skin);
      return told;
    };
    expect(fight('triceratops', { guards: 9 })).toEqual(['red']);
    expect(fight('triceratops', { guards: 4, throws: 5 })).toEqual(['green', 'pink']);
    expect(fight('triceratops', { guards: 20 })).toEqual([]);
    expect(fight(hero, { homes: 2, specials: 5 })).toEqual(['sky', 'purple']);
    expect(fight('velociraptor', { rivals: 2 })).toEqual(['black']);
    expect(fight('pteranodon')).toEqual(['white']);
    expect(fight('pteranodon', { perfects: 3, finishes: 3 })).toEqual(['silver', 'gold']);
    expect(progress.skins(hero).size).toBe(SKINS.length);
    expect(progress.skins('triceratops').has('red')).toBe(false);
    // 다시 켜도 남고, 스토리를 처음으로 되돌려도 색은 남는다.
    const again = new ProgressStore(storage);
    expect(again.takeNews()).toBeUndefined();
    again.reset();
    expect(again.untouched).toBe(true);
    expect(new ProgressStore(storage).skins(hero).has('gold')).toBe(true);
  });

  it('저장값이 이상해도 처음 상태로 읽는다', () => {
    const storage = memory();
    storage.setItem('dino-fighters.arcade.v1', JSON.stringify({ feats: { tyrannosaurus: { plays: -2, guards: 3 }, triceratops: null, x: { plays: 9 } }, met: { tyrannosaurus: ['x', 'triceratops', 'tyrannosaurus'], triceratops: 4 } }));
    const progress = new ProgressStore(storage), hero = 'tyrannosaurus';
    expect([progress.times(hero, 'plays'), progress.times(hero, 'guards'), progress.times(hero, 'foes'), progress.times('triceratops', 'plays'), progress.times('x', 'plays')]).toEqual([0, 3, 1, 0, 0]);
  });
});
