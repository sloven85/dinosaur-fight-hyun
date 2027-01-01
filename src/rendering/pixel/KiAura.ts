import { snapToScale, type SpriteAssets, type SpriteFrame } from './SpeciesSprite';

/**
 * 특수기를 쓸 수 있을 때 몸 뒤에 도는 기. 막 찼을 때만 삐죽삐죽 타오르고,
 * 그 뒤로는 공룡을 가리지 않게 테두리의 작은 빛으로 잦아든다. 화면에만 쓴다.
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
const LAYERS = [[1, 3, 0.28], [0.66, 2, 0.45], [0.34, 1, 0.8]] as const;
const COL = 2;
/** 막 찼을 때 불꽃이 솟는 높이와, 잦아든 뒤의 높이(그림 px). */
const FLARE = 30, REST = 6;
/** 타올랐다가 잦아들기까지(프레임). */
export const FLARE_FRAMES = 40;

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

/** 게이지가 찬 뒤 시간에 따른 불꽃 높이(그림 px). */
export function rise(age: number): number {
  return Math.min(1, age / 8) * (REST + (FLARE - REST) * Math.max(0, 1 - age / FLARE_FRAMES));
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
  const tall = rise(age);
  // 숨 쉬듯 천천히 밝아졌다 어두워진다.
  const breath = 0.8 + 0.2 * Math.cos(age * 0.08);
  g.save();
  g.translate(snapToScale(x, scale), snapToScale(y, scale));
  g.scale(flip, 1);
  if (lean) { g.translate(0, -sole * scale); g.rotate(lean); }
  const alpha = g.globalAlpha;
  LAYERS.forEach(([height, spread, strength], layer) => {
    g.fillStyle = INKS[player === 0 ? 0 : 1][layer];
    g.globalAlpha = alpha * strength * breath;
    glow![layer].forEach((spans, i) => {
      if (i % COL) return;
      const col = i - spread;
      spans.forEach(([top, bottom], n) => {
        // 불꽃은 맨 위 윤곽에서만 솟는다.
        const from = Math.round(top - (n ? 0 : tall * height * spike(col, age)));
        const to = Math.min(frame.h, bottom);
        if (to > from) g.fillRect((col - frame.anchor.x) * scale, (from - frame.anchor.y) * scale, COL * scale, (to - from) * scale);
      });
    });
  });
  g.restore();
}
