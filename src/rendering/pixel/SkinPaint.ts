import { skinColor, type Look } from '../../data/skins';

/**
 * 색을 바꾼 그림. 시트를 통째로 바꾸지 않고, 화면에 나오는 프레임만 그때그때 칠해 기억해 둔다.
 */
interface Rect { x: number; y: number; w: number; h: number }

/** 기억해 두는 프레임 수. 두 공룡이 한 판에 쓰는 그림을 모두 담는다. */
const KEEP = 500;

const painted = new Map<string, HTMLCanvasElement>();
const sheetIds = new WeakMap<object, number>();
const colors = new Map<string, Map<number, number>>();
let nextSheet = 1;
let scratch: CanvasRenderingContext2D | null = null;

/** 프레임 하나를 칠한 그림(크기는 프레임 그대로). 바꿀 색이 없거나 칠할 수 없으면 null. */
export function paintFrame(image: CanvasImageSource, frame: Rect, characterId: string, look: Look): HTMLCanvasElement | null {
  if (typeof look !== 'string' || look === 'base' || typeof document === 'undefined') return null;
  let sheet = sheetIds.get(image);
  if (!sheet) sheetIds.set(image, sheet = nextSheet++);
  const key = `${sheet}|${look}|${frame.x},${frame.y},${frame.w},${frame.h}`;
  const kept = painted.get(key);
  if (kept) {
    painted.delete(key);
    painted.set(key, kept);
    return kept;
  }
  scratch ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const canvas = document.createElement('canvas'), out = canvas.getContext('2d');
  if (!scratch || !out) return null;
  const { w, h } = frame;
  // 크기를 다시 적으면 깨끗하게 지워진다.
  scratch.canvas.width = canvas.width = w;
  scratch.canvas.height = canvas.height = h;
  scratch.drawImage(image, frame.x, frame.y, w, h, 0, 0, w, h);
  const dots = scratch.getImageData(0, 0, w, h), { data } = dots;
  let table = colors.get(`${characterId}|${look}`);
  if (!table) colors.set(`${characterId}|${look}`, table = new Map());
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const from = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
    let to = table.get(from);
    if (to === undefined) table.set(from, to = skinColor(characterId, look, data[i], data[i + 1], data[i + 2]));
    data[i] = to >> 16;
    data[i + 1] = (to >> 8) & 255;
    data[i + 2] = to & 255;
  }
  out.putImageData(dots, 0, 0);
  painted.set(key, canvas);
  if (painted.size > KEEP) painted.delete(painted.keys().next().value!);
  return canvas;
}
