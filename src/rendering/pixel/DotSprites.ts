/**
 * 도트 스프라이트/초상 공급원 (메뉴·선택·VS·결과·HUD 공용).
 *
 * - 그림은 아티스트가 그린 프레임을 1:1(아트 px = 아트 px)로 옮긴다. 확대·축소·모자이크 없음.
 * - 2P 팔레트 시트가 있으면 미러전 2P는 그 시트에서 그린다(같은 좌표·같은 크기).
 * - 시트는 요청한 캐릭터만 그때 받는다. 준비 전에는 false/null을 돌려주고 호출부가 대체 그림을 그린다.
 */
import { bodyScale } from '../../combat/duel';
import { PACK_ART } from '../../data';
import type { Look } from '../../data/skins';
import type { AssetLoader } from '../AssetLoader';
import { paintFrame } from './SkinPaint';

type SpriteState = 'idle' | 'walk' | 'jump' | 'light' | 'strong' | 'special' | 'hit' | 'flail' | 'down' | 'victory';

interface IndexEntry { character: string }
interface IndexData { species: Record<string, IndexEntry> }
interface ManifestFrame { x: number; y: number; w: number; h: number; anchor: { x: number; y: number } }
interface ManifestData {
  image: string;
  p2Image?: string;
  frames: ManifestFrame[];
  clips: Record<SpriteState, { frames: number[] }>;
}

export interface DotPortrait {
  image: CanvasImageSource;
  sx: number; sy: number; sw: number; sh: number;
}

export interface DotSpritesApi {
  request(characterId: string): void;
  warm(characterIds: readonly string[]): Promise<void>;
  portrait(characterId: string, look?: Look, size?: number): DotPortrait | null;
  drawPortrait(g: CanvasRenderingContext2D, characterId: string, x: number, y: number, size: number, look?: Look): boolean;
  drawState(
    g: CanvasRenderingContext2D, characterId: string, state: SpriteState, step: number,
    x: number, footY: number, facing: 1 | -1, look?: Look,
  ): boolean;
  has(characterId: string): boolean;
  /** 서 있는 그림의 크기와, 그 안에서 발이 놓인 자리. */
  frameSize(characterId: string): { w: number; h: number; x: number; y: number } | null;
}

/** 초상 상자(아트 px). 머리가 잘리지 않는 크기(보드 슬롯 49px보다 조금 크게 그린다). */
export const PORTRAIT_SIZE = 66;
const ROOT = 'dev-art/species/';

let shared: DotSpriteSet | null = null;

/** 화면들이 같은 시트와 같은 로딩을 공유한다(중복 요청 없음). */
export function dotSprites(loader: AssetLoader): DotSpriteSet {
  if (!shared) shared = new DotSpriteSet(loader);
  return shared;
}

/** 테스트용: 공유 인스턴스를 비운다. */
export function resetDotSprites(): void {
  shared = null;
}

class DotSpriteSet implements DotSpritesApi {
  private index: Record<string, string> | null = null;
  private indexPending: Promise<void> | null = null;
  private readonly manifests = new Map<string, ManifestData | null>();
  private readonly sheets = new Map<string, CanvasImageSource | null>();
  private readonly p2Sheets = new Map<string, CanvasImageSource | null>();
  private readonly ready = new Set<string>();

  // A successful VS load supersedes menu failures, even pending idle callbacks.
  adopt(id: string, manifest: ManifestData, image: CanvasImageSource, p2?: CanvasImageSource): void {
    this.ready.add(id);
    this.requested.add(id);
    this.manifests.set(id, manifest);
    this.sheets.set(id, image);
    this.p2Sheets.set(id, p2 ?? null);
  }
  private readonly requested = new Set<string>();
  private readonly loads = new Map<string, Promise<void>>();
  /** 1P 시트를 모두 받을 때까지 미뤄 둔 2P 시트. */
  private waitingP2: (() => void)[] = [];
  private loading = 0;

  constructor(private readonly loader: AssetLoader) {}

  private async ensureIndex(): Promise<void> {
    if (this.index) return;
    if (!this.indexPending) {
      this.indexPending = (async () => {
        const raw = await this.loader.loadJson<IndexData>(`${ROOT}index.json`);
        const map: Record<string, string> = {};
        for (const [folder, entry] of Object.entries({ ...raw?.species, ...PACK_ART })) map[entry.character] = folder;
        this.index = map;
      })().catch(() => { this.index = {}; });
    }
    await this.indexPending;
  }

  request(characterId: string): void {
    if (this.requested.has(characterId)) return;
    this.requested.add(characterId);
    this.loading++;
    this.loads.set(characterId, this.load(characterId).finally(() => {
      if (--this.loading > 0) return;
      for (const start of this.waitingP2.splice(0)) start();
    }));
  }

  /** 여러 공룡의 1P 시트를 미리 받는다. */
  async warm(characterIds: readonly string[]): Promise<void> {
    for (const id of characterIds) this.request(id);
    await Promise.all(characterIds.map((id) => this.loads.get(id)));
  }

  private async load(characterId: string): Promise<void> {
    await this.ensureIndex();
    if (this.ready.has(characterId)) return;
    const folder = this.index?.[characterId];
    if (!folder) { this.manifests.set(characterId, null); return; }
    const manifest = await this.loader.loadJson<ManifestData>(`${ROOT}${folder}/duel.json`);
    if (this.ready.has(characterId)) return;
    if (!manifest) { this.manifests.set(characterId, null); return; }
    this.manifests.set(characterId, manifest);
    const image = await this.loader.loadImage(`${ROOT}${folder}/${manifest.image}`);
    if (this.ready.has(characterId)) return;
    this.sheets.set(characterId, image);
    // 2P 팔레트 시트는 미러전에서만 쓴다. 선택 화면에서 12종을 한꺼번에 받으면 대역폭이 두 배가 되고
    // 썸네일이 그만큼 늦게 뜬다(11/4 제보). 1P 시트가 뜬 뒤 유휴 시간에 채운다.
    if (manifest.p2Image) {
      const p2Path = `${ROOT}${folder}/${manifest.p2Image}`;
      const loadP2 = (): void => {
        void this.loader.loadImage(p2Path).then((alt) => {
          if (!this.ready.has(characterId)) this.p2Sheets.set(characterId, alt);
        });
      };
      const ric = (globalThis as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
      this.waitingP2.push(() => {
        if (ric) ric(loadP2, { timeout: 1500 });
        else setTimeout(loadP2, 120);
      });
    }
  }

  has(characterId: string): boolean {
    return !!this.sheets.get(characterId);
  }

  frameSize(characterId: string): { w: number; h: number; x: number; y: number } | null {
    const manifest = this.manifests.get(characterId), frame = manifest?.frames[manifest.clips.idle.frames[0]];
    return frame && this.has(characterId) ? { w: frame.w, h: frame.h, x: frame.anchor.x, y: frame.anchor.y } : null;
  }

  private sheet(characterId: string, look: Look): CanvasImageSource | null {
    return (look === true ? this.p2Sheets.get(characterId) ?? this.sheets.get(characterId) : this.sheets.get(characterId)) ?? null;
  }

  portrait(characterId: string, look: Look = false, size = PORTRAIT_SIZE): DotPortrait | null {
    const manifest = this.manifests.get(characterId);
    if (!manifest) { this.request(characterId); return null; }
    const image = this.sheet(characterId, look);
    const frame = manifest.frames[manifest.clips.idle.frames[0]];
    if (!image || !frame) return null;
    // 머리는 앞쪽(오른쪽)·위쪽. 상자를 프레임 안으로 밀어 넣는다(1:1 그대로, 확대 없음).
    // 자르는 크기는 **요청한 상자 크기**를 따른다: 66 으로 잘라 놓고 36 상자에 가운데만 클립하면
    // 머리가 아니라 목·턱만 남는다(HUD 초상 결함 2026-10-31).
    const sw = Math.min(size, frame.w);
    const sh = Math.min(size, Math.round(frame.h * 0.78), frame.h);
    const sx = clamp(frame.x + frame.w - sw, frame.x, frame.x + frame.w - sw);
    // Stegosaurus carries its eye at (161,64), below the dorsal plates.
    const top = characterId === 'stegosaurus' ? 64 - sh / 2 : frame.h * 0.02;
    const sy = clamp(frame.y + Math.round(top), frame.y, frame.y + frame.h - sh);
    const painted = paintFrame(image, frame, characterId, look);
    return painted ? { image: painted, sx: sx - frame.x, sy: sy - frame.y, sw, sh } : { image, sx, sy, sw, sh };
  }

  drawPortrait(g: CanvasRenderingContext2D, characterId: string, x: number, y: number, size: number, look: Look = false): boolean {
    const portrait = this.portrait(characterId, look, size);
    if (!portrait) return false;
    g.save();
    g.imageSmoothingEnabled = false;
    // 초상이 상자보다 크면 상자 밖으로 넘치지 않게 자른다(확대·축소 없음).
    g.beginPath();
    g.rect(Math.round(x), Math.round(y), size, size);
    g.clip();
    const ox = Math.round(x + (size - portrait.sw) / 2);
    const oy = Math.round(y + (size - portrait.sh) / 2);
    g.drawImage(portrait.image, portrait.sx, portrait.sy, portrait.sw, portrait.sh, ox, oy, portrait.sw, portrait.sh);
    g.restore();
    return true;
  }

  /** 상태 클립의 n번째 그림을 발 기준으로 1:1로 그린다. */
  drawState(
    g: CanvasRenderingContext2D, characterId: string, state: SpriteState, step: number,
    x: number, footY: number, facing: 1 | -1, look: Look = false,
  ): boolean {
    const manifest = this.manifests.get(characterId);
    if (!manifest) { this.request(characterId); return false; }
    const image = this.sheet(characterId, look);
    const clip = manifest.clips[state] ?? manifest.clips.idle;
    if (!image || !clip || clip.frames.length === 0) return false;
    const index = clip.frames[((step % clip.frames.length) + clip.frames.length) % clip.frames.length];
    const frame = manifest.frames[index];
    if (!frame) return false;
    g.save();
    g.imageSmoothingEnabled = false;
    g.translate(Math.round(x), Math.round(footY));
    g.scale(facing, 1);
    const painted = paintFrame(image, frame, characterId, look);
    g.drawImage(
      painted ?? image, painted ? 0 : frame.x, painted ? 0 : frame.y, frame.w, frame.h,
      -frame.anchor.x, -frame.anchor.y, frame.w, frame.h,
    );
    g.restore();
    return true;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** 작은 칸에 머리 전체가 들어가게 초상을 3분의 2로 그린다(640×360 격자에서 도트 한 칸 = 화면 2px). */
export function drawFace(
  g: CanvasRenderingContext2D, sprites: DotSpritesApi, id: string, x: number, y: number, size: number, look: Look = false, flip = false,
): boolean {
  // 몸을 줄인 공룡도 얼굴 카드는 똑같이 꽉 차게 그린다.
  const zoom = 2 / 3 / bodyScale(id);
  g.save();
  g.translate(flip ? x + size : x, y);
  g.scale(flip ? -zoom : zoom, zoom);
  const drawn = sprites.drawPortrait(g, id, 0, 0, Math.floor(size / zoom), look);
  g.restore();
  return drawn;
}
