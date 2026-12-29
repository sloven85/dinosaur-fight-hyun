import type { MoveData, Rect } from './types';

// Collision and animation share the same inclusive closing windows. A projectile
// has its own lifetime, and damage to an already held target never opens a box.
export function contactWindows(m: MoveData) {
  const s = m.script!;
  return s.grab ? [s.grab] : (s.hits ?? []).filter(h => h.box);
}

export function closing(t: number, h: { from: number; to: number }) {
  return t >= h.from && t <= h.to;
}

export function overlapPoint(box: Rect, hurt: Rect, dir: number) {
  const left = Math.max(box.left, hurt.left), right = Math.min(box.right, hurt.right);
  const top = Math.max(box.top, hurt.top), bottom = Math.min(box.bottom, hurt.bottom);
  const inset = Math.min(16, (right - left) / 2);
  return { x: dir > 0 ? left + inset : right - inset, y: (top + bottom) / 2 };
}
