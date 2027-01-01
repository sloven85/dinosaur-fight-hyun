import { describe, expect, it } from 'vitest';
import { directionsAt, nearestButton } from './TouchPad';

describe('화면 방향판', () => {
  it('네 방향과 대각선을 읽고, 가운데는 비워 둔다', () => {
    expect(directionsAt(0.05, 0.1, true)).toEqual([]);
    expect(directionsAt(0.8, 0, true)).toEqual(['right']);
    expect(directionsAt(-0.8, 0, true)).toEqual(['left']);
    expect(directionsAt(0, -0.8, true)).toEqual(['up']);
    expect(directionsAt(0, 0.8, true)).toEqual(['down']);
    expect(directionsAt(0.6, -0.6, true)).toEqual(['right', 'up']);
  });
  it('옆으로 밀다 조금 기울어도 뛰거나 앉지 않고, 메뉴에서는 한 방향만 준다', () => {
    expect(directionsAt(0.8, 0.35, true)).toEqual(['right']);
    expect(directionsAt(0.6, -0.6, false)).toHaveLength(1);
  });
});

describe('화면 공격 버튼', () => {
  const spots = [{ x: 0, y: 0, r: 40 }, { x: 90, y: 0, r: 40 }];
  it('조금 빗나가도 가까운 버튼이 눌리고, 멀면 눌리지 않는다', () => {
    expect(nearestButton(-50, 10, spots)).toBe(0);
    expect(nearestButton(50, 0, spots)).toBe(1);
    expect(nearestButton(0, 90, spots)).toBe(-1);
  });
});
