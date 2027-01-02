import type { Fighter } from '../../combat/Fighter';
import { isPack } from '../../data';
import { PIXEL_ART_SCALE as S } from './PixelBackground';
import { support, type Pose } from './DuelMotion';

/** 앞 대시에서 땅에 닿아 멈추는 마지막 프레임 수. */
const BRAKE = 4;
/** 뒤로 뛸 때 가장 높이 뜨는 높이(아트 px). 앞 대시는 땅을 스치듯 낮게 난다. */
const HOP = 13;
const SKIM = 4;
const TRAIL = 11;

/** 대시 그림: 앞은 몸을 뻗어 낮게 뛰어들고, 뒤는 몸을 세운 채 폴짝 물러난다. */
export function dashPose(f: Fighter, p: Pose): void {
  if (f.dashFrames <= 0) return;
  const { frames, clips } = p.assets.manifest;
  const [spring, leap, third] = clips.jump.frames;
  // 확장팩 공룡의 셋째 그림은 발을 접고 떠 있는 것이라, 내려설 때는 웅크린 그림을 쓴다.
  const land = isPack(f.data.id) ? spring : third;
  const left = f.dashFrames, done = f.dashTotal - left;
  const arc = Math.sin(Math.PI * Math.min(1, done / Math.max(1, f.dashTotal - 1)));
  if (f.dashForward) {
    p.frame = frames[done < 1 || left <= BRAKE ? land : leap];
    if (left > BRAKE) p.y -= Math.round(SKIM * arc) * S;
    p.lean = left > BRAKE ? 5 / 32 : 0;
  } else {
    p.frame = frames[left <= 2 ? land : spring];
    p.y -= Math.round(HOP * arc) * S;
    p.lean = left <= 2 ? 0 : -3 / 32;
  }
  p.sole = support(p, p.lean);
}

/** 뒤를 눌러 버티는 그림: 걸음을 멈추고 몸을 뒤로 젖힌다. */
export function bracePose(f: Fighter, p: Pose): void {
  if (!f.bracing) return;
  const { frames, clips } = p.assets.manifest;
  p.frame = frames[clips.idle.frames[0]];
  p.x -= f.facing * 2 * S;
  p.lean = -3 / 32;
  p.sole = support(p, p.lean);
}

/** 대시가 지나간 자리에 남는 잔상. 대시가 끝나면 빠르게 사라진다. */
export class DashTrail {
  private shots: { pose: Pose; age: number }[] = [];

  step(f: Fighter, pose: Pose | undefined): void {
    for (const shot of this.shots) shot.age++;
    this.shots = this.shots.filter((shot) => shot.age < TRAIL);
    if (pose && f.dashFrames > 0 && f.dashFrames % 2 === 0) this.shots.push({ pose: { ...pose }, age: 0 });
  }

  clear(): void { this.shots = []; }

  /** 오래된 것부터, 바로 앞 그림과 겹치는 것은 빼고 돌려준다. */
  *visible(): Generator<{ pose: Pose; alpha: number }> {
    for (const { pose, age } of this.shots) if (age > 1) yield { pose, alpha: 0.5 * (1 - age / TRAIL) };
  }
}
