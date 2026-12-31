import { describe, expect, it } from 'vitest';
import { buildKeyboardBindings } from '../../input/bindings';
import { ATTACKS, STRIP_UNIT_W, guideLayout, guideWord, type GuideAction, type GuideKeys } from './KeyGuide';

const ALL: GuideAction[] = ['up', 'left', 'down', 'right', ...ATTACKS];
const keys = (player: 0 | 1, mapping = {}, pad = false): GuideKeys => ({ player, binding: buildKeyboardBindings(mapping)[player], pad });

describe('키 안내는 실제 키보드 자리대로 놓는다', () => {
  it('1P: T가 F와 G 사이 위에, W가 A와 D 사이 위에 있다', () => {
    const { spots, blanks } = guideLayout(keys(0), ALL);
    const at = (a: GuideAction) => spots.get(a)!;
    expect(at('grab').y).toBe(at('light').y - 1);
    expect(at('grab').x).toBeGreaterThan(at('light').x);
    expect(at('grab').x).toBeLessThan(at('heavy').x);
    expect([at('left'), at('down'), at('right'), at('light'), at('heavy'), at('special')].map((s) => s.x)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(at('up').x).toBeGreaterThan(at('left').x);
    expect(at('up').x).toBeLessThan(at('right').x);
    // W와 T 사이의 E, R.
    expect(blanks).toHaveLength(2);
  });

  it('2P: 방향키는 글자 키 오른쪽에 있고 P가 L과 ; 사이 위에 있다', () => {
    const { spots } = guideLayout(keys(1), ALL);
    const at = (a: GuideAction) => spots.get(a)!;
    expect(at('left').x).toBeGreaterThan(at('special').x + 1);
    expect(at('up').x).toBe(at('down').x);
    expect(at('grab').x).toBeGreaterThan(at('light').x);
    expect(at('grab').x).toBeLessThan(at('heavy').x);
  });

  it('가까운 키로 바꾸면 자리도 따라가고, 멀거나 없는 키면 기본 모양을 쓴다', () => {
    const near = guideLayout(keys(0, { '1.grab': ['KeyY'] }), ATTACKS);
    expect(near.spots.get('grab')!.x).toBeGreaterThan(near.spots.get('heavy')!.x);
    const base = guideLayout(keys(0), ATTACKS);
    for (const code of ['Space', 'KeyP', 'Digit9', 'KeyF']) expect(guideLayout(keys(0, { '1.grab': [code] }), ATTACKS).spots).toEqual(base.spots);
  });

  it('패드는 마름모로 놓는다', () => {
    const { spots } = guideLayout(keys(0, {}, true), ATTACKS);
    const at = (a: GuideAction) => spots.get(a)!;
    expect(at('heavy').y).toBeLessThan(at('light').y);
    expect(at('grab').y).toBeGreaterThan(at('light').y);
    expect(at('light').x).toBeLessThan(at('special').x);
  });

  it('겹치는 키가 없고 두 사람 것이 화면 폭에 들어간다', () => {
    for (const k of [keys(0), keys(1), keys(0, {}, true)]) {
      const spots = [...guideLayout(k, ALL).spots.values()];
      for (const a of spots) for (const b of spots) if (a !== b && a.y === b.y) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(1);
    }
    expect((guideLayout(keys(0), ATTACKS).w + guideLayout(keys(1), ATTACKS).w) * STRIP_UNIT_W).toBeLessThan(400);
  });

  it('막기는 상대 반대쪽 키에 적는다', () => {
    expect([guideWord(0, 'left'), guideWord(0, 'right'), guideWord(1, 'left'), guideWord(1, 'right')]).toEqual(['막기', '앞으로', '앞으로', '막기']);
  });
});
