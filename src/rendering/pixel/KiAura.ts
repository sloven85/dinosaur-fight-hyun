import { snapToScale, type SpriteAssets, type SpriteFrame } from './SpeciesSprite';

/**
 * 특수기를 쓸 수 있을 때 몸 뒤에서 솟는 삐죽삐죽한 기.
 * 그 순간의 몸 윤곽을 따라 불꽃이 자라므로 어떤 자세에서도 공룡을 감싼다. 화면에만 쓴다.
 */
type Span = readonly [top: number, bottom: number];
/** 세로줄마다 이어진 구간들(위에서 아래로). 첫 줄은 왼쪽으로 번진 폭만큼 앞에서 시작한다. */
type Columns = ReadonlyArray<readonly Span[]>;

/** 1P는 붉은 금빛, 2P는 푸른빛: 바깥 → 가운데 → 속. */
const INKS = [
  ['#ff5a1e', '#ffb02e', '#fff2a0'],
  ['#2a6cff', '#4cc4ff', '#d8fbff'],
] as const;
/** [불꽃 높이 배수, 몸 밖으로 번지는 폭, 진하기] */
const LAYERS = [[1, 6, 0.5], [0.66, 4, 0.62], [0.34, 2, 0.85]] as const;
const COL = 2;
export const AURA_RISE = 18;

const glows = new WeakMap<SpriteFrame, readonly Columns[]>();

/** 몸이 있는 구간을 세로줄마다 찾는다(그림 칸 기준 px). */
export function bodyColumns(pixels: Uint8ClampedArray, stride: number, f: SpriteFrame): Columns {
  return Array.from({ length: f.w }, (_, x) => {
    const spans: Span[] = [];
    for (let y = 0, from = -1; y <= f.h; y++) {
      const solid = y < f.h && pixels[((f.y + y) * stride + f.x + x) * 4 + 3] > 0;
      if (solid && from < 0) from = y;
      if (!solid && from >= 0) { spans.push([from, y]); from = -1; }
    }
    return spans;
  });
}

/** 몸을 사방으로 spread만큼 부풀린 모양. 다리 사이처럼 넓은 틈은 그대로 비어 있다. */
export function puff(body: Columns, spread: number): Columns {
  return Array.from({ length: body.length + spread * 2 }, (_, i) => {
    const near: Span[] = [];
    for (let d = -spread; d <= spread; d++) {
      const more = Math.round(Math.sqrt(spread * spread - d * d));
      for (const [top, bottom] of body[i - spread + d] ?? []) near.push([top - more, bottom + more]);
    }
    near.sort((a, b) => a[0] - b[0]);
    const spans: [number, number][] = [];
    for (const [top, bottom] of near) {
      const last = spans.at(-1);
      if (last && top <= last[1]) last[1] = Math.max(last[1], bottom);
      else spans.push([top, bottom]);
    }
    return spans;
  });
}

/** 뾰족한 이빨 모양 0~1. 자리마다 다른 빠르기로 솟았다 꺼진다. */
export function spike(col: number, time: number): number {
  const tooth = (width: number, speed: number, seed: number): number => {
    const at = col / width + seed, cell = Math.floor(at), side = Math.abs(at - cell - 0.5) * 2;
    const life = ((time * speed + ((cell * 73 + seed * 31) % 17) / 17) % 1 + 1) % 1;
    return Math.max(0, 1 - side * 1.15) * (0.45 + 0.55 * Math.sin(life * Math.PI));
  };
  return Math.max(tooth(13, 0.045, 0), 0.72 * tooth(8, 0.07, 5.4));
}

export function drawKiAura(
  g: CanvasRenderingContext2D, assets: SpriteAssets, frame: SpriteFrame, player: number,
  x: number, y: number, facing: 1 | -1, scale: number, lean: number, sole: number, age: number,
): void {
  if (!assets.pixels) return;
  let glow = glows.get(frame);
  if (!glow) {
    const body = bodyColumns(assets.pixels, assets.image.width, frame);
    glows.set(frame, glow = LAYERS.map(([, spread]) => puff(body, spread)));
  }
  const flip = facing * (assets.manifest.facing === 'right' ? 1 : -1);
  // 막 찼을 때 크게 확 타올랐다가 잦아든다.
  const grow = Math.min(1, age / 8) * (1 + 0.9 * Math.max(0, 1 - age / 34));
  g.save();
  g.translate(snapToScale(x, scale), snapToScale(y, scale));
  g.scale(flip, 1);
  if (lean) { g.translate(0, -sole * scale); g.rotate(lean); }
  const alpha = g.globalAlpha;
  LAYERS.forEach(([height, spread, strength], layer) => {
    g.fillStyle = INKS[player === 0 ? 0 : 1][layer];
    g.globalAlpha = alpha * strength;
    glow![layer].forEach((spans, i) => {
      if (i % COL) return;
      const col = i - spread;
      spans.forEach(([top, bottom], n) => {
        // 불꽃은 맨 위 윤곽에서만 솟는다.
        const from = Math.round(top - (n ? 0 : AURA_RISE * 1.7 * height * grow * spike(col, age)));
        const to = Math.min(frame.h, bottom);
        if (to > from) g.fillRect((col - frame.anchor.x) * scale, (from - frame.anchor.y) * scale, COL * scale, (to - from) * scale);
      });
    });
  });
  g.restore();
}
