/** 맞은 순간의 그림 반동(감쇠 스프링). 위치·판정에는 되먹이지 않는다. */
export type BodyRegion = 'head' | 'torso' | 'leg' | 'tail';
export interface Spring { value: number; velocity: number }
export type Reaction = Record<BodyRegion, Spring>;
export const newReaction = (): Reaction => Object.fromEntries(
  ['head', 'torso', 'leg', 'tail'].map(k => [k, { value: 0, velocity: 0 }]),
) as Reaction;
export const REACTION_LIMITS: Record<BodyRegion, number> = { head: 12, torso: 16, leg: 7, tail: 10 };

export function stepReaction(reaction: Reaction, dt: number): void {
  // Fixed/substepped damped springs. Never feed displacement back into damage or root velocity.
  const n = Math.max(1, Math.ceil(Math.min(dt, 0.1) * 120));
  const h = Math.min(dt, 0.1) / n;
  for (const region of Object.keys(reaction) as BodyRegion[]) {
    const s = reaction[region];
    for (let i = 0; i < n; i++) {
      s.velocity += (-190 * s.value - 22 * s.velocity) * h;
      s.value += s.velocity * h;
      const limit = REACTION_LIMITS[region];
      if (Math.abs(s.value) > limit) { s.value = Math.sign(s.value) * limit; s.velocity = 0; }
    }
    if (Math.abs(s.value) < 0.015 && Math.abs(s.velocity) < 0.04) s.value = s.velocity = 0;
  }
}
