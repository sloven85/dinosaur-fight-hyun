/**
 * 화면 공통 스타일 — 색, 격자, 띠, 글씨.
 *
 *  - 공룡·배경·도형은 도트 격자에 맞춘다. 메뉴와 전투 정보는 640×360(1칸 = 화면 3px), 전투 무대는 480×270(4px).
 *  - 글씨는 굵은 글꼴을 화면 해상도로 굽는다. 테두리 상자 대신 크기·색·비스듬한 띠로 중요한 것을 가른다.
 *  - 둥근 모서리·그라디언트·흐린 그림자는 쓰지 않는다.
 */
import { language, tr } from '../../i18n';
import type { AssetLoader } from '../AssetLoader';
import { BODY_FONT, KANA_FONT, TITLE_FONT, faceFor, hanFont } from './PixelFont';

/** 메뉴·선택 화면: 아티스트 UI 원본 640×360 → 1920×1080. */
export const DOT_K_UI = 3;
/** 전투 화면: 계약(2026-10-29) 480×270 창 → 1920×1080. */
export const DOT_K_BATTLE = 4;

export const DOT = {
  ink: '#120d1c',
  deep: '#1a1428',
  shade: '#261d39',
  panel: '#2f2446',
  panelTop: '#443562',
  stone: '#6a5a8c',
  stoneLight: '#958ab2',
  moss: '#8fd66a',
  parchment: '#e6d7a5',
  parchmentMid: '#cdbd8c',
  parchmentDark: '#a08a5c',
  gold: '#ffc62e',
  goldDark: '#e07a1a',
  white: '#fff3d6',
  dim: '#b9b2c9',
  p1: '#ff4a3a',
  p2: '#38a0ff',
  hp: '#7be04a',
  hpLow: '#ff5a3a',
  hpBack: '#4a2036',
  meter: '#a45cff',
} as const;

/** 정수 격자로 맞춘다(아트 px → 화면 px). */
export function snap(value: number, k: number): number {
  return Math.round(value / k) * k;
}

/** 지금 그리는 격자의 배율. 글씨를 화면 해상도로 구울 때 쓴다. */
let gridK = DOT_K_UI;

/** 아트 좌표계에서 그린다: 컨텍스트를 k배로 늘리고, 이후 좌표는 모두 '아트 px'이다. */
export function inDotGrid(
  g: CanvasRenderingContext2D,
  k: number,
  draw: (g: CanvasRenderingContext2D) => void,
): void {
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.imageSmoothingEnabled = false;
  inDotScale(g, k, () => draw(g));
  g.restore();
}

/** 이미 옮기거나 흔든 좌표 위에서 도트 배율만 맞춘다(전투 무대). */
export function inDotScale(g: CanvasRenderingContext2D, k: number, draw: () => void): void {
  const outer = gridK;
  g.save();
  g.scale(k, k);
  gridK = k;
  draw();
  gridK = outer;
  g.restore();
}

/** 아트 좌표(=k배 스케일 상태)에서 채운 사각형. */
export function box(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  g.fillStyle = color;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** 1px 테두리. */
export function outline(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  box(g, x, y, w, 1, color);
  box(g, x, y + h - 1, w, 1, color);
  box(g, x, y, 1, h, color);
  box(g, x + w - 1, y, 1, h, color);
}

/** 비스듬한 띠. 위쪽이 오른쪽으로 lean만큼 밀린다. */
export function slab(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, lean = 0.35): void {
  for (let i = 0; i < h; i++) box(g, x + (h - i) * lean, y + i, w, 1, color);
}

/** 납작한 판. 색 있는 윗줄(top)과 테두리(border)는 필요할 때만 준다. */
export function panel(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  options: { fill?: string; top?: string; border?: string } = {},
): void {
  box(g, x, y, w, h, options.fill ?? DOT.panel);
  if (options.top) box(g, x, y, w, 2, options.top);
  if (options.border) outline(g, x, y, w, h, options.border);
}

/** 2px 체커 디더(면을 어둡게 깔 때). 그라디언트 대신 쓴다. */
export function dither(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  step = 2,
): void {
  g.fillStyle = color;
  for (let yy = 0; yy < h; yy += step) {
    for (let xx = (yy / step) % 2 === 0 ? 0 : step; xx < w; xx += step * 2) {
      g.fillRect(Math.round(x + xx), Math.round(y + yy), Math.min(step, w - xx), 2);
    }
  }
}

// --- 글씨 ---

export interface DotTextStyle {
  size?: number;
  color?: string;
  align?: 'left' | 'center' | 'right';
  /** 크게 쓰더라도 읽기 편한 설명 글꼴로(대사). */
  body?: boolean;
  /** 이 폭(아트 px)을 넘으면 글자를 줄인다. 말이 길어지는 언어를 위한 것이다. */
  max?: number;
}

export interface TitleStyle {
  align?: 'left' | 'center' | 'right';
  /** 아래쪽 절반의 색. */
  two?: string;
  /** 테두리 두께와 아래로 늘어뜨리는 길이(아트 px). */
  rim?: number;
  drop?: number;
  lean?: number;
  /** 이 폭(아트 px)을 넘으면 글자를 줄인다. 말이 길어지는 언어를 위한 것이다. */
  max?: number;
}

/** 크기와 여백은 모두 아트 px. inset은 그림 왼쪽·위쪽에서 글자 잉크까지의 거리. */
interface BakedText {
  canvas: HTMLCanvasElement | null;
  width: number;
  height: number;
  inset: number;
  /** 맞춤 기준선 위로 솟은 잉크 높이(É의 점 등). 낮은 글자뿐이면 음수. */
  rise: number;
}

const FALLBACK = '"Galmuri11", "NanumSquare", "Noto Sans CJK KR", system-ui, sans-serif';
const baked = new Map<string, BakedText>();

/** 글꼴이 로드되면 이전(폴백 글꼴로 구운) 글자 캐시를 버린다. */
export function clearBakedText(): void {
  baked.clear();
}

/** 글자 폭(아트 px). 캔버스가 없는 테스트 환경에서는 글자 수로 어림한다. */
export function dotTextWidth(value: string, size: number, body = false): number {
  return bake(value, size, DOT.white, body).width;
}

/** max 안에 들어갈 때까지 줄인 글자 크기. */
export function fitSize(value: string, size: number, max = Infinity, body = false): number {
  while (size > 8 && dotTextWidth(value, size, body) > max) size--;
  return size;
}

/** 글자 높이(아트 px, 잉크 기준). */
export function dotTextHeight(value: string, size: number): number {
  return bake(value, size, DOT.white).height;
}

function bake(korean: string, size: number, color: string, body = false, fx?: TitleStyle): BakedText {
  const value = tr(korean);
  const k = gridK;
  const key = `${k}|${size}|${color}|${body}|${fx ? `${fx.two}/${fx.rim}/${fx.drop}/${fx.lean}` : ''}|${value}`;
  const hit = baked.get(key);
  if (hit) return hit;
  const face = faceFor(size, body);
  const keep = (result: BakedText): BakedText => {
    if (baked.size > 1500) baked.clear();
    baked.set(key, result);
    return result;
  };
  const blank = { canvas: null, width: Math.max(1, value.length * (/[\u3041-\uD7A3]/.test(value) ? face.advance : face.advance * 0.62)), height: size, inset: 0, rise: 0 };
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  const c = canvas?.getContext('2d');
  if (!canvas || !c) return keep(blank);
  const han = hanFont(face.family, language(), clearBakedText);
  const font = `${face.px * k}px "${face.family}", "${face.family === TITLE_FONT ? BODY_FONT : TITLE_FONT}", ${han ? `"${han}", ` : ''}"${KANA_FONT[face.family]}", ${FALLBACK}`;
  c.font = font;
  const m = c.measureText(value);
  const left = Math.ceil(m.actualBoundingBoxLeft), right = Math.ceil(m.actualBoundingBoxRight);
  const up = Math.ceil(m.actualBoundingBoxAscent), down = Math.ceil(m.actualBoundingBoxDescent);
  const w = left + right, h = up + down;
  // 로마자는 대문자 높이에 맞춘다. 잉크 위쪽에 맞추면 É나 소문자만 든 줄이 저마다 오르내린다.
  // 가나와 한자도 글자마다 높이가 달라(へ, ー) 키 큰 글자에 맞춘다.
  const ruler = /[\u3041-\u30FF]/.test(value) ? 'ホ' : /[\u4E00-\u9FFF]/.test(value) ? '回' : /[A-Za-z\u00C0-\u017F]/.test(value) && !/[\u3131-\uD7A3]/.test(value) ? 'H' : null;
  const caps = ruler ? Math.ceil(c.measureText(ruler).actualBoundingBoxAscent) : up;
  if (w <= 0 || h <= 0) return keep({ ...blank, width: m.width / k });
  const rim = (fx?.rim ?? 0) * k, drop = (fx?.drop ?? 0) * k, lean = fx?.lean ?? 0;
  const pad = Math.ceil(rim + drop + h * Math.abs(lean)) + 1;
  canvas.width = w + pad * 2;
  canvas.height = h + pad * 2;
  c.font = font;
  c.lineJoin = 'miter';
  c.miterLimit = 2;
  // 글자 가운데를 축으로 기울여 정렬 위치가 바뀌지 않게 한다.
  c.setTransform(1, 0, -lean, 1, pad + left + lean * (pad + h / 2), 0);
  const y = pad + up;
  if (rim) {
    c.lineWidth = rim * 2;
    c.strokeStyle = c.fillStyle = DOT.ink;
    for (let d = 0; d <= drop; d += k) c.strokeText(value, 0, y + d);
    c.fillText(value, 0, y + drop);
  }
  c.fillStyle = color;
  c.fillText(value, 0, y);
  if (fx?.two) {
    c.save();
    c.beginPath();
    c.rect(-pad * 2, Math.round((pad + h * 0.56) / k) * k, w + pad * 5, h);
    c.clip();
    c.fillStyle = fx.two;
    c.fillText(value, 0, y);
    c.restore();
  }
  return keep({ canvas, width: w / k, height: (ruler ? caps : h) / k, inset: pad / k, rise: (up - caps) / k });
}

/** 구운 글자를 화면 픽셀에 맞춰 놓는다. (x, y)는 정렬 기준의 잉크 위쪽. */
function stamp(g: CanvasRenderingContext2D, b: BakedText, x: number, y: number, align: DotTextStyle['align']): void {
  if (!b.canvas) return;
  const left = align === 'center' ? x - b.width / 2 : align === 'right' ? x - b.width : x;
  const at = (v: number): number => Math.round((v - b.inset) * gridK) / gridK;
  g.imageSmoothingEnabled = false;
  g.drawImage(b.canvas, at(left), at(y - b.rise), b.canvas.width / gridK, b.canvas.height / gridK);
}

/** 글씨. (x, y)는 style.align 기준의 **글자 잉크 위쪽**이다. */
export function text(g: CanvasRenderingContext2D, value: string, x: number, y: number, style: DotTextStyle = {}): void {
  stamp(g, bake(value, fitSize(value, style.size ?? 12, style.max, style.body), style.color ?? DOT.white, style.body), x, y, style.align);
}

/** 가운데 정렬 글자(잉크 높이의 세로 중앙 기준). */
export function textCenter(g: CanvasRenderingContext2D, value: string, cx: number, cy: number, style: DotTextStyle = {}): void {
  const b = bake(value, fitSize(value, style.size ?? 12, style.max, style.body), style.color ?? DOT.white, style.body);
  stamp(g, b, cx, cy - b.height / 2, 'center');
}

/** 기울이고 테두리를 두른 큰 글씨(제목·이름·연타). cy는 세로 가운데. */
export function title(g: CanvasRenderingContext2D, value: string, x: number, cy: number, size: number, color: string, style: TitleStyle = {}): void {
  const b = bake(value, fitSize(value, size, style.max), color, false, { two: style.two, rim: style.rim ?? 2, drop: style.drop ?? 2, lean: style.lean ?? 0.14 });
  stamp(g, b, x, cy - b.height / 2, style.align);
}

/** 줄을 바꿀 수 있는 조각들. 보통은 띄어쓰기와 。！？ 뒤에서, 한자는 글자마다 나누되 문장 부호는 앞 글자에 붙인다. 이으면 원래 글이 된다. */
export function linePieces(line: string): string[] {
  if (/[\u4E00-\u9FFF]/.test(line) && !/[\u3041-\u30FF]/.test(line)) {
    return line.match(/\s*[「“（]*(?:[\u4E00-\u9FFF]|[^\s\u4E00-\u9FFF，。、！？：；…」”）「“（]+)?[，。、！？：；…」”）]*/g)!.filter(Boolean);
  }
  return line.match(/ *[^ 。！？]*[。！？]*」?/g)!.filter(Boolean);
}

/** 여러 줄(줄바꿈 문자 기준). */
export function textLines(
  g: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  style: DotTextStyle = {},
  lineGap = 4,
): void {
  const size = style.size ?? 12;
  tr(value).split('\n').forEach((line, i) => {
    text(g, line, x, y + i * (size + lineGap), style);
  });
}

// --- 아티스트 UI 보드 ---

export type UiBoard = 'title' | 'menu' | 'stage';

const BOARD_PATH: Record<UiBoard, string> = {
  title: 'dev-art/ui/title_640x360.png',
  menu: 'dev-art/ui/menu_640x360.png',
  stage: 'dev-art/ui/stage_640x360.png',
};

/** 보드 그림을 미리 받는다. 화면에 들어가기 전에 불러 둬야 빈 배경이 보이지 않는다. */
export async function warmBoards(loader: AssetLoader): Promise<void> {
  await loader.loadImages(Object.values(BOARD_PATH));
}

const boardCache = new Map<UiBoard, CanvasImageSource | null>();
const boardPending = new Set<UiBoard>();

/** 보드 그림을 한 번만 받아 둔다(없으면 null → 절차적 도트 배경으로 대체). */
export function uiBoard(loader: AssetLoader, board: UiBoard): CanvasImageSource | null {
  const cached = boardCache.get(board);
  if (cached !== undefined) return cached;
  if (!boardPending.has(board)) {
    boardPending.add(board);
    void loader.loadImage(BOARD_PATH[board]).then((image) => {
      if (image) boardCache.set(board, image);
      boardPending.delete(board);
    }).catch(() => boardPending.delete(board));
  }
  return null;
}

/** 보드 한 장을 화면 전체에 1:1 아트 격자로 깐다(640×360 × 3 = 1920×1080). */
export function drawUiBoard(g: CanvasRenderingContext2D, image: CanvasImageSource): void {
  g.imageSmoothingEnabled = false;
  g.drawImage(image, 0, 0, 640, 360);
}
