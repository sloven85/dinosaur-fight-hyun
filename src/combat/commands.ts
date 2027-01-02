import { GRAB_CATCH, GRAB_FRAMES, GRAB_THROW, GRABS, grabEvents, grabKeys, throwFrame } from './grabs';
import type { MoveData } from './types';

/** 약+강 강타 · ↓+약+강 잡기 · 대시 중 공격 · ↓+강 띄우기. */
export type Command = 'smash' | 'grab' | 'rush' | 'rise';
const specs = {
  smash: { name: '강타', start: 11, drive: 48, reach: 110, damage: 15, push: 190, frames: 36 },
  grab: { name: '잡기', start: 5, drive: 0, reach: 46, damage: 13, push: 0, frames: GRAB_FRAMES },
  rush: { name: '대시 공격', start: 7, drive: 148, reach: 72, damage: 10, push: 130, frames: 32 },
  rise: { name: '띄우기', start: 9, drive: 36, reach: 84, damage: 10, push: 0, frames: 40 },
};

/** stretch는 재빠른 공룡이 더 깊이 내딛는 비율. */
export function commandMove(id: Command, base: MoveData, front: number, body: number, stretch = 1): MoveData {
  const { name, start, damage, push } = specs[id], drive = Math.round(specs[id].drive * stretch);
  const rise = id === 'rise';
  const grab = GRABS[base.id.split('_')[0]] ?? GRABS.tyrannosaurus;
  const reach = specs[id].reach + (id === 'grab' ? grab.reach ?? 0 : 0);
  // 빨리 던지는 공룡은 그만큼 먼저 움직일 수 있다.
  const frames = specs[id].frames - (id === 'grab' ? GRAB_THROW - throwFrame(grab) : 0);
  const box = { x: front - body - 130, y: rise ? -500 : -320, w: reach + 130, h: rise ? 490 : 292 };
  const window = { from: start, to: start + 2, box };
  return {
    ...base, id, name, startupFrames: start, activeFrames: 3, recoveryFrames: frames - start - 3,
    damage: id === 'grab' ? grab.damage : damage, knockback: push, hitstunFrames: 17, hitstopFrames: 8, hitboxes: [],
    script: id === 'grab' ? {
      frames, reach, grab: { ...window, success: GRAB_CATCH, miss: GRAB_FRAMES },
      keys: grabKeys(grab), events: grabEvents(grab),
    } : {
      frames, reach, keys: [{ f: 0, x: 0 }, { f: start, x: drive, ease: id === 'rush' ? 'out' : 'in' },
        { f: start + 4, x: drive + 12 }, { f: frames - 1, x: drive }],
      hits: [{ ...window, damage, knockback: push, hitstun: 17, hitstop: 8,
        ...(rise && { launch: { vx: 150, vy: -1080 }, knockdown: 20 }) }],
    },
  };
}
