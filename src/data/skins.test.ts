import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '.';
import { SKINS, resolveLooks, skinColor, type Feat } from './skins';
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
  it('그 공룡으로 해낸 만큼 그 공룡의 색이 열리고, 열릴 때 한 번만 알린다', () => {
    const storage = memory(), progress = new ProgressStore(storage), hero = 'tyrannosaurus';
    expect([...progress.skins(hero)]).toEqual(['base']);
    const told: string[] = [];
    const fight = (n: number, ...feats: Feat[]): void => {
      progress.recordFight(hero, ['plays', ...feats]);
      for (let news = progress.takeNews(); news; news = progress.takeNews()) told.push(`${n}:${news.skin}`);
    };
    for (let n = 1; n <= 5; n++) fight(n);
    for (let n = 6; n <= 11; n++) fight(n, 'wins');
    expect(told).toEqual(['1:red', '2:green', '3:sky', '5:pink', '7:purple', '7:white', '10:black']);
    for (let n = 12; n <= 15; n++) fight(n, 'wins', 'cleans', 'finishes');
    expect(told.slice(7)).toEqual(['14:silver', '14:gold']);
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
    storage.setItem('dino-fighters.arcade.v1', JSON.stringify({ feats: { tyrannosaurus: { plays: -2, wins: 3 }, triceratops: null, x: { plays: 9 } } }));
    const progress = new ProgressStore(storage), hero = 'tyrannosaurus';
    expect([progress.times(hero, 'plays'), progress.times(hero, 'wins'), progress.times('triceratops', 'plays'), progress.times('x', 'plays')]).toEqual([0, 3, 0, 0]);
  });
});
