import { STAGES } from '../../data';
import type { AssetLoader } from '../AssetLoader';
import { ASLEEP, CALM_SNOW, drawChill, drawSnowfall } from './Weather';

/**
 * 도트 배경 3레이어 재생기 (개발 비교판).
 *
 * 규격(jk 확정 2026-10-29): 아트 1px = 화면 4px. 캐릭터와 배경이 같은 격자를 쓴다.
 *  - 창(화면에 보이는 범위)은 아트 기준 480×270 = 1920×1080 ÷ 4.
 *  - 배경 레이어는 640×360 아트 px 그대로 4배로 그린다 → 2560×1440. 창보다 큰 것이 정상이다.
 *  - 창은 레이어 가운데를 보여 주고, 시차만큼 민다. 레이어가 창보다 넓으므로 남는
 *    여백(±(레이어-창)/2) 안에서만 움직여 화면에 빈 곳이 생기지 않는다.
 *  - 지면선 standLine(아트 행)을 캐릭터 발 높이에 맞춘다.
 *
 * 캐릭터를 줄여 배경에 맞추지 않는다. 배율이 어긋나면 배경 쪽을 고친다.
 */

/** 아트 1px = 화면 4px (고정). */
export const PIXEL_ART_SCALE = 4;
/** 창(아트 px). 1920×1080 화면 ÷ 4. */
export const PIXEL_VIEW_W = 480;
export const PIXEL_VIEW_H = 270;
/** 배경 레이어 원본(아트 px). 창보다 크다. */
export const PIXEL_LAYER_W = 640;
export const PIXEL_LAYER_H = 360;

/**
 * 도트 3레이어 시차 비율 — 전투 화면과 결과 화면이 같은 값을 쓴다(한 곳만 고치면 둘 다 따라온다).
 * 전투는 화면 px로 그리고 결과 화면은 아트 px로 그리지만, '얼마나 밀리는가'는 같은 비율이어야
 * 같은 경기장 위에 서 있는 것처럼 보인다.
 */
export const LAYER_PARALLAX = { far: 0.25, mid: 0.6, ground: 1 } as const;

/** 레이어 파일과 좌우 블리드 폭(원본 px). pad가 0이면 타일로 깐다. */
export interface PixelLayerRef { file: string; pad?: number }

export interface PixelStageLayers {
  stage: string;
  native: [number, number];
  /** 캐릭터가 서는 지면선(원본 행). 캐릭터 셀의 footY와 같은 값이어야 한다. */
  standLine: number;
  /** dim은 먼 그림에서 햇살을 걷어 낸 판. 해가 들지 않는 날씨에만 먼 그림 위에 덮는다(없어도 된다). */
  layers: { far: PixelLayerRef | string; mid: PixelLayerRef | string; ground: PixelLayerRef | string; dim?: PixelLayerRef | string };
}

const layerNames = (spec: PixelStageLayers): ('far' | 'mid' | 'ground' | 'dim')[] => ['far', 'mid', 'ground', ...(spec.layers.dim ? ['dim' as const] : [])];

/** 문자열(파일 이름) 또는 {file, pad} 둘 다 받는다. */
export function layerRef(value: PixelLayerRef | string): PixelLayerRef {
  return typeof value === 'string' ? { file: value, pad: 0 } : { file: value.file, pad: value.pad ?? 0 };
}

/**
 * 도트 배경 레이어 아트가 실제로 있는 경기장.
 *
 * 아트가 없는 경기장은 layers.json을 아예 요청하지 않고 절차적 도트 배경(PixelStageFallback)으로 간다 —
 * 없는 파일을 요청하면 콘솔에 404가 남는다(기존판은 도트 배경이 없어 404가 0건).
 * 이 목록은 `dev-art/stages/<id>/layers.json`이 있는 폴더와 정확히 같아야 하고,
 * `stageLayers.test.ts`가 디스크와 대조해 어긋나면 실패한다(아트가 늘면 목록도 같이 는다).
 */
export const DOT_STAGE_LAYER_ART: readonly string[] = ['jungle', 'volcano', 'desert', 'cave', 'lagoon', 'snow', 'swamp', 'meadow', 'museum'];

/** 그림을 빌려 쓰는 경기장이면 빌려 온 쪽의 id. */
const artOf = (stage: string): string => STAGES.find((one) => one.id === stage)?.art ?? stage;
const hasSnow = (stage: string): boolean => STAGES.find((one) => one.id === stage)?.snow ?? false;
const seconds = (): number => performance.now() / 1000;

export function hasDotStageLayers(stage: string): boolean {
  return DOT_STAGE_LAYER_ART.includes(artOf(stage));
}

const clampInt = (v: number): number => (Number.isFinite(v) ? Math.round(v) : 0);

/** 화면 폭이 창(480)의 정수배일 때만 k를 돌려준다. 아니면 도트 배경을 그리지 않는다(레터박스 원칙). */
export function pixelScaleFor(width: number): number | null {
  if (!Number.isFinite(width) || width <= 0 || width % PIXEL_VIEW_W !== 0) return null;
  const k = width / PIXEL_VIEW_W;
  return Number.isInteger(k) && k >= 1 && k <= 8 ? k : null;
}

/**
 * 블리드가 있는 레이어도, 없는 레이어도 같은 규칙으로 그린다: 레이어 한 장을 4배로 그리고
 * 창(화면) 가운데를 보여 준다. 시차만큼 민 dx는 레이어가 창보다 넓어서 생기는 여백
 * (±(레이어폭-화면폭)/2) 안으로 자른다 — 끝까지 밀어도 화면에 빈 곳이 생기지 않는다.
 * pad는 그림 자체에 여백이 있으면 그만큼 더 밀 수 있다는 표시일 뿐, 그리기 규칙은 하나다.
 */
export function drawCenteredLayer(
  g: CanvasRenderingContext2D,
  image: CanvasImageSource,
  k: number,
  dx: number,
  pad: number,
  top: number,
  width: number,
): void {
  const layerW = (PIXEL_LAYER_W + pad * 2) * k;
  const layerH = PIXEL_LAYER_H * k;
  if (layerW <= 0) return;
  // 레이어가 화면보다 좁으면(있을 수 없지만) 가로로 이어 붙인다.
  if (layerW < width) { drawTiledLayer(g, image, k, dx, top, width, layerW, layerH); return; }
  const slack = Math.round((layerW - width) / 2);
  const shift = Math.max(-slack, Math.min(slack, clampInt(dx)));
  // 그리기 원점을 배율 격자에 맞춘다 — 아트 픽셀 블록이 캐릭터와 같은 격자에 놓인다.
  const snapped = Math.round(shift / k) * k;
  g.drawImage(image, clampInt((width - layerW) / 2 + snapped), top, layerW, layerH);
}

/**
 * 레이어 하나를 가로 타일로 깐다(레이어가 화면보다 좁을 때의 안전망). dx는 시차로 밀린 양.
 * 픽셀이 반 자리에 걸리지 않도록 dx와 그리기 좌표를 모두 정수로 맞춘다.
 */
export function drawTiledLayer(
  g: CanvasRenderingContext2D,
  image: CanvasImageSource,
  k: number,
  dx: number,
  top: number,
  width: number,
  layerW = PIXEL_LAYER_W,
  layerH = PIXEL_LAYER_H,
): void {
  const tileW = layerW * k;
  const tileH = layerH * k;
  if (tileW <= 0) return;
  const shift = ((clampInt(dx) % tileW) + tileW) % tileW;
  // 딱 맞아떨어지면 왼쪽에 빈 타일을 한 장 더 깔지 않는다.
  const startX = shift === 0 ? 0 : shift - tileW;
  for (let x = startX; x < width; x += tileW) {
    g.drawImage(image, x, top, tileW, tileH);
  }
}

/**
 * 배경 3레이어를 읽어 그린다. 아트가 없으면 false를 돌려 호출부가 기존 배경으로 넘어간다.
 */
export interface PixelLayerSet {
  spec: PixelStageLayers;
  far: CanvasImageSource;
  mid: CanvasImageSource;
  ground: CanvasImageSource;
  dim: CanvasImageSource | null;
}

/** VS 화면에서 경기장 레이어를 미리 받아 둔다 — 대전 첫 프레임부터 배경이 서게(정종길 11/27). */
export async function preloadPixelStage(loader: AssetLoader, id: string): Promise<void> {
  if (!hasDotStageLayers(id)) return;
  const stage = artOf(id);
  const raw = await loader.loadJson<PixelStageLayers>(`dev-art/stages/${stage}/layers.json`);
  if (!raw?.layers) throw new Error('경기장 정보 누락');
  const layers = await Promise.all(layerNames(raw).map((name) => (
    loader.loadImage(`dev-art/stages/${stage}/${layerRef(raw.layers[name]!).file}`)
  )));
  if (!layers.every(Boolean)) throw new Error('경기장 배경 누락');
  stageSpecs.set(stage, raw);
}

/** VS 화면에서 받아 둔 레이어 정보 — 대전 첫 프레임부터 배경이 서게 한다. */
const stageSpecs = new Map<string, PixelStageLayers>();

export class PixelBackground {
  private readonly images = new Map<string, CanvasImageSource>();
  private readonly specs = new Map<string, PixelStageLayers>();
  private readonly pending = new Set<string>();
  private disposed = false;
  /** 경기장 자료와 상관없이 눈을 내릴지(아케이드 이야기의 날씨를 싸움에 잇는다). */
  snow = false;

  constructor(private readonly loader: AssetLoader, private readonly root = 'dev-art/stages/') {}

  /** 무대의 3레이어를 꺼낸다. 아직 없으면 로딩을 걸고 null(호출부는 대체 배경을 쓴다). */
  private layersFor(id: string): PixelLayerSet | null {
    if (!hasDotStageLayers(id)) return null;
    const stage = artOf(id);
    const spec = this.specs.get(stage) ?? this.adoptCached(stage);
    if (!spec) { this.ensure(stage); return null; }
    // 이미지는 '폴더/파일' 전체 경로로 보관한다 — 파일 이름만으로 찾으면 영원히 못 찾는다.
    const pathFor = (name: 'far' | 'mid' | 'ground'): string => `${this.root}${stage}/${layerRef(spec.layers[name]).file}`;
    const far = this.images.get(pathFor('far'));
    const mid = this.images.get(pathFor('mid'));
    const ground = this.images.get(pathFor('ground'));
    if (!far || !mid || !ground) { this.ensure(stage); return null; }
    const dim = spec.layers.dim ? this.images.get(`${this.root}${stage}/${layerRef(spec.layers.dim).file}`) ?? null : null;
    return { spec, far, mid, ground, dim };
  }

  /** 이 무대의 도트 배경을 그릴 수 있으면 true. */
  render(
    g: CanvasRenderingContext2D,
    stage: string,
    groundY: number,
    focusX: number,
    width: number,
    height: number,
    parallax: { far: number; mid: number; ground: number },
  ): boolean {
    const k = pixelScaleFor(width);
    if (!k) return false;
    const layers = this.layersFor(stage);
    if (!layers) return false;
    const { spec } = layers;

    // 지면선을 캐릭터 발 높이에 맞춘다. k=4면 레이어(1440)가 화면(1080)보다 커서 위가 잘린다 — 정상.
    // top도 배율 격자에 맞춘다(지면선 행이 격자에 걸쳐 있으면 아트 픽셀이 반 칸 어긋난다).
    const top = Math.round((groundY - spec.standLine * k) / k) * k;
    const center = width / 2;
    // The world transform includes corner pan and shake. Keep layer edges
    // outside the viewport even when parallax is already at its limit.
    const shift = Math.ceil(Math.abs(g.getTransform?.().e ?? 0) / k) * k;
    const offset = (coef: number, pad = 0): number => {
      const slack = Math.max(0, (PIXEL_LAYER_W + 2 * pad) * k / 2 - center - shift);
      return Math.max(-slack, Math.min(slack, -clampInt((focusX - center) * coef)));
    };

    g.save();
    g.imageSmoothingEnabled = false;
    // 프레임 위쪽이 남으면(지면선 정렬 때문에 생기는 몇 px) 원경 첫 행으로 메운다.
    if (top > 0) {
      g.fillStyle = '#000';
      g.fillRect(0, 0, width, top);
    }
    for (const [ref, image, coef] of [
      [layerRef(spec.layers.far), this.snow && layers.dim ? layers.dim : layers.far, parallax.far],
      [layerRef(spec.layers.mid), layers.mid, parallax.mid],
      [layerRef(spec.layers.ground), layers.ground, parallax.ground],
    ] as const) {
      drawCenteredLayer(g, image, k, offset(coef, ref.pad), ref.pad ?? 0, top, width);
    }
    g.restore();
    const world = this.snow ? ASLEEP : hasSnow(stage) ? CALM_SNOW : null;
    if (world) {
      drawChill(g, world, -shift, -60, width + 2 * shift, height + 120);
      g.save();
      g.scale(k, k);
      drawSnowfall(g, seconds(), world, Math.ceil(width / k));
      g.restore();
    }

    // 캐릭터가 배경에서 떠 보이지 않게 아주 옅게 눌러 준다(기존 배경과 같은 처리).
    g.fillStyle = 'rgba(20, 24, 30, 0.12)';
    g.fillRect(-shift, -60, width + 2 * shift, height + 120);
    return true;
  }

  /**
   * 메뉴 계열 화면(640×360 아트 격자)용 렌더 — 같은 3레이어를 **아트 1px = 1px**로 깐다.
   *
   * 결과 화면은 전투가 끝난 그 경기장 위에 이어 서야 한다(마스터 2026-10-31: "결과 화면 배경을
   * 밀림 배경 위에 어둡게"). 그래서 전투와 같은 레이어·같은 시차 비율을 쓰고, 배율만 화면 격자에
   * 맞춘다. 레이어 원본이 640×360이라 아트 격자에 정확히 들어간다(확대·축소 없음).
   * 그릴 수 없으면 false — 호출부가 같은 팔레트의 도트 판으로 대신한다.
   */
  renderArt(
    g: CanvasRenderingContext2D,
    stage: string,
    focusX: number,
    width: number,
    parallax: { far: number; mid: number; ground: number } = LAYER_PARALLAX,
    shade = this.snow ? 1 : 0,
  ): boolean {
    const layers = this.layersFor(stage);
    if (!layers) return false;
    const center = width / 2;
    const offset = (coef: number): number => -clampInt((focusX - center) * coef);
    g.save();
    g.imageSmoothingEnabled = false;
    for (const [ref, image, coef] of [
      [layerRef(layers.spec.layers.far), layers.far, parallax.far],
      [layerRef(layers.spec.layers.mid), layers.mid, parallax.mid],
      [layerRef(layers.spec.layers.ground), layers.ground, parallax.ground],
    ] as const) {
      drawCenteredLayer(g, image, 1, offset(coef), ref.pad ?? 0, 0, width);
      // 해가 가려진 만큼 햇살 없는 판을 덮는다.
      if (image === layers.far && layers.dim && shade > 0) {
        g.globalAlpha = shade;
        drawCenteredLayer(g, layers.dim, 1, offset(coef), ref.pad ?? 0, 0, width);
        g.globalAlpha = 1;
      }
    }
    g.restore();
    const world = this.snow ? ASLEEP : hasSnow(stage) ? CALM_SNOW : null;
    if (world) {
      drawChill(g, world, 0, 0, width, PIXEL_LAYER_H);
      drawSnowfall(g, seconds(), world, width);
    }
    return true;
  }

  /** 미리 받아 둔 레이어 정보를 즉시 채택한다(비동기 대기 없이 첫 프레임부터 그린다). */
  private adoptCached(stage: string): PixelStageLayers | null {
    const cached = stageSpecs.get(stage);
    if (!cached) return null;
    this.specs.set(stage, cached);
    layerNames(cached).forEach((name) => {
      const path = `${this.root}${stage}/${layerRef(cached.layers[name]!).file}`;
      const image = this.loader.image(path);
      if (image) this.images.set(path, image);
    });
    return cached;
  }

  private ensure(stage: string): void {
    if (!hasDotStageLayers(stage)) return;
    if (this.pending.has(stage) || this.disposed) return;
    this.pending.add(stage);
    void (async () => {
      try {
        const raw = await this.loader.loadJson<PixelStageLayers>(`${this.root}${stage}/layers.json`);
        if (!raw || !raw.layers || !Number.isFinite(raw.standLine)) throw new Error(`${stage} 배경 레이어 정보를 읽지 못했습니다.`);
        const loaded = await Promise.all(
          layerNames(raw).map(async (name) => {
            const path = `${this.root}${stage}/${layerRef(raw.layers[name]!).file}`;
            const image = await this.loader.loadImage(path);
            return [path, image] as const;
          }),
        );
        if (loaded.some(([, image]) => !image)) throw new Error(`${stage} 배경 PNG를 읽지 못했습니다.`);
        if (this.disposed) return;
        for (const [path, image] of loaded) this.images.set(path, image as CanvasImageSource);
        this.specs.set(stage, raw);
      } catch {
        // 아트가 아직 없으면 기존 배경을 그대로 쓴다(콘솔만 남기지 않고 조용히 넘어간다).
      } finally {
        this.pending.delete(stage);
      }
    })();
  }

  dispose(): void {
    this.disposed = true;
    this.images.clear();
    this.specs.clear();
  }
}
