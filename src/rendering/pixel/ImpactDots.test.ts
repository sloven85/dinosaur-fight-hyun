import { expect, it, vi } from 'vitest';
import { ImpactDots } from './ImpactDots';
import type { MatchEvent } from '../../combat/Match';

const hit: MatchEvent = { type: 'hit', kind: 'light', direction: -1, player: 0, x: 100, y: -20 };
function view(d: ImpactDots) {
  const g = { save() {}, restore() {}, translate: vi.fn(), scale: vi.fn(), fillRect: vi.fn() };
  d.render(g as unknown as CanvasRenderingContext2D);
  return g;
}
it('ignores windup, missed attack cues and throw release', () => {
  const d = new ImpactDots();
  d.add({ ...hit, type: 'special' }, 400);
  d.add({ ...hit, type: 'fx', fx: 'dust' }, 400);
  d.add({ ...hit, grip: 'release' }, 400);
  expect(view(d).fillRect).not.toHaveBeenCalled();
});
it('anchors a grip immediately, leaves the jaw center open and expires', () => {
  const d = new ImpactDots();
  d.add({ ...hit, type: 'fx', grip: 'catch', kind: 'heavy' }, 400, { x: 80, y: -60 });
  const g = view(d);
  expect(g.translate).toHaveBeenCalledWith(80, 340);
  expect(g.scale).toHaveBeenCalledWith(-4, 4);
  expect(g.fillRect).toHaveBeenCalled();
  for (const [x,y,w,h] of g.fillRect.mock.calls) expect(x+w<=-5 || x>=5 || y+h<=-5 || y>=5).toBe(true);
  for (let i=0;i<11;i++) d.tick();
  expect(view(d).fillRect).not.toHaveBeenCalled();
});
it('keeps both sides of a trade and uses projectile overlap over a stale socket', () => {
  const d = new ImpactDots();
  d.add(hit, 400); d.add({ ...hit, type: 'guard' }, 400);
  d.add({ ...hit, player: 1, dot: { projectile: true, x: 56, y: -32, move: 'special' } }, 400, hit);
  expect(view(d).translate.mock.calls).toEqual([[100,380],[56,368]]);
  d.clear(); expect(view(d).fillRect).not.toHaveBeenCalled();
});
