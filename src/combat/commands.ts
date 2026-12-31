import { GRAB_CATCH, GRAB_FRAMES, GRAB_THROW, GRABS, grabEvents, grabKeys, throwFrame } from './grabs';
import type { MoveData } from './types';

// Relative numpad directions. Only a completed 236 prefix can borrow a jump.
export class RisingInput {
  private index = 0;
  private side = 0;
  private age = 0;
  private dwell = 0;

  reset() { this.index = this.age = this.dwell = 0; }

  read(side: number, dir: number, heavy: boolean, cancel: boolean) {
    const sequence = [2, 3, 6, 9, 8];
    const pending = this.index >= 4;
    if (cancel || side !== this.side || ++this.age > 48 || ++this.dwell > (pending ? 8 : 16)) {
      this.reset();
      this.side = side;
      if (pending || cancel) return { jump: pending && !cancel };
    }
    // 대각선(3, 9)은 건너뛰어도 된다.
    const skip = (this.index === 1 && dir === 6) || (this.index === 3 && dir === 8) ? 1 : 0;
    if (dir === sequence[this.index + skip]) {
      if (!this.index) this.age = 0;
      this.index += 1 + skip;
      this.dwell = 0;
    } else if (dir !== sequence[this.index - 1] && !(this.index === 5 && dir === 5)) {
      this.reset();
      if (dir === 2) this.index = 1;
      return { jump: pending };
    }
    if (heavy) {
      const launch = this.index === 5;
      this.reset();
      return { launch };
    }
    return { defer: this.index >= 4 };
  }
}

export type Command = 'smash' | 'grab' | 'rush' | 'rise';
const specs = {
  smash: { name: '강타', start: 11, drive: 48, reach: 110, damage: 15, push: 190, frames: 36 },
  grab: { name: '잡기', start: 5, drive: 0, reach: 46, damage: 13, push: 0, frames: GRAB_FRAMES },
  rush: { name: '대시 공격', start: 7, drive: 148, reach: 72, damage: 10, push: 130, frames: 32 },
  rise: { name: '띄우기', start: 9, drive: 36, reach: 84, damage: 12, push: 0, frames: 40 },
};

export function commandMove(id: Command, base: MoveData, front: number, body: number): MoveData {
  const { name, start, drive, damage, push } = specs[id];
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
        ...(rise && { launch: { vx: 200, vy: -1080 }, knockdown: 10 }) }],
    },
  };
}
