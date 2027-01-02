import type { Fighter } from '../../combat/Fighter';
import type { Match } from '../../combat/Match';
import { TIME_UP_FRAMES } from '../../core/constants';
import { PACK_ART } from '../../data';
import type { AssetLoader } from '../AssetLoader';
import { renderPlaceholder, renderShadow } from './FighterBase';
import { LAYER_PARALLAX, PIXEL_ART_SCALE, PIXEL_VIEW_H, PIXEL_VIEW_W, PixelBackground, pixelScaleFor } from './PixelBackground';
import {
  ART_CLIPS, SPRITE_STATES, STATE_LABELS, SpriteClock, drawSpriteFrame, fallenFrame, sampleFighter, attackBaseline,
  CROUCH_FRAMES, crouchFrame, isCrouched, parseSpriteManifest, type SpriteAssets, type SpriteState,
} from './SpeciesSprite';
import { PLAYER_COLORS, drawGroundRing, drawHeadMarker, markerShapeFor } from './PlayerMarker';
import { contactOffsetArt } from './ContactAlign';
import { onArt, ceiling, outline, strike, support, type Pose } from './DuelMotion';
import { drawKiAura } from './KiAura';
import { DashTrail, bracePose, dashPose } from './DashMotion';
import { diveDepth, divePose, drawFoam, drawPool } from './DiveMotion';
import { drawDizzy, dizzyPose } from './DizzyArt';
import { flightPose, grabPose } from './GrabMotion';
import { drawCrestFlare, showFor } from './Showcase';
import { uniqueTips } from './UniqueTips';
import { inkAt, projectileInk, shotNames, type Mask } from './InkCollision';
import { dotSprites } from './DotSprites';
import { renderDotBackdrop } from './PixelStageFallback';

const ROOT = 'dev-art/species/';

// Reserve the entire reaction before impact. Following individual flail cells
// would bounce the camera during hitstop and again on wake-up.
const rearReach = new WeakMap<SpriteAssets, number>();
function reactionReach(assets: SpriteAssets): number {
  const cached = rearReach.get(assets);
  if (cached !== undefined) return cached;
  const { frames, clips, facing } = assets.manifest;
  let reach = 0;
  for (const state of ['idle','walk','jump','hit','flail'] as const) {
    for (const i of clips[state].frames) {
      const f = frames[i];
      const rear = facing === 'right' ? f.anchor.x : f.w - f.anchor.x;
      // Ground recoil can add eight art pixels to the hit drawing.
      reach = Math.max(reach, rear + (state === 'hit' ? 8 : 0));
    }
  }
  rearReach.set(assets, reach * PIXEL_ART_SCALE);
  return reach * PIXEL_ART_SCALE;
}

interface IndexEntry { character: string; frames?: number; sheet?: [number, number] }
interface SpeciesIndex { version: number; cell: [number, number]; footY: number; anchorX: number; scale: number; species: Record<string, IndexEntry> }

/** 대전 시작 전에 미리 받아 두는 캐시. 같은 폴더는 한 번만 읽는다(모듈 전역, 씬이 바뀌어도 유지). */
const speciesAssets = new Map<string, Promise<SpriteAssets>>();
let indexCache: Promise<SpeciesIndex | null> | null = null;

function loadIndex(loader: AssetLoader): Promise<SpeciesIndex | null> {
  indexCache ??= loader.loadJson<SpeciesIndex>(`${ROOT}index.json`).then((index) => index && { ...index, species: { ...index.species, ...PACK_ART } });
  return indexCache;
}

/**
 * VS 화면에서 두 종의 도트 시트를 미리 받아 둔다.
 * 이게 없으면 대전 시작이 그만큼 늦어진다(11/27 제보).
 */
export async function preloadSpecies(loader: AssetLoader, ids: readonly string[]): Promise<void> {
  const index = await loadIndex(loader);
  if (!index) { indexCache = null; throw new Error('도트 목록 누락'); }
  const folders = ids
    .map((id) => Object.entries(index.species).find(([, entry]) => entry.character === id)?.[0])
    .filter((folder): folder is string => !!folder);
  if (folders.length !== ids.length) throw new Error('도트 종 누락');
  const loaded = await Promise.all(folders.map((folder) => loadSpecies(loader, folder)));
  loaded.forEach(({manifest,image,p2}, i) => dotSprites(loader).adopt(ids[i], manifest, image, p2));
}

function loadSpecies(loader: AssetLoader, folder: string): Promise<SpriteAssets> {
  const cached = speciesAssets.get(folder);
  if (cached) return cached;
  const promise = readSpecies(loader, folder).catch((error: unknown) => {
    speciesAssets.delete(folder);
    throw error;
  });
  speciesAssets.set(folder, promise);
  return promise;
}

async function readSpecies(loader: AssetLoader, folder: string): Promise<SpriteAssets> {
  const raw = await loader.loadJson<unknown>(`${ROOT}${folder}/duel.json`);
  if (!raw) throw new Error(`${folder} manifest를 읽지 못했습니다.`);
  const manifest = parseSpriteManifest(raw);
  const image = await loader.loadImage(`${ROOT}${folder}/${manifest.image}`);
  if (!image) throw new Error(`${folder} 시트 PNG를 읽지 못했습니다.`);
  if (manifest.frames.some((f) => f.x + f.w > image.naturalWidth || f.y + f.h > image.naturalHeight)) {
    throw new Error(`${folder} 시트 경계를 벗어난 프레임이 있습니다.`);
  }
  // 시트 하단의 투명 1~2줄을 로드 시 한 번만 보정한다. 두 팔레트 공통.
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d');
  const outlines = new Map<SpriteAssets['manifest']['frames'][number], number[]>();
  let pixels, jawPixels;
  if (ctx) {
    ctx.drawImage(image, 0, 0);
    const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    pixels=rgba;
    for (const state of ['light', 'strong', 'special'] as const) {
      for (const index of manifest.clips[state].frames) {
        const frame = manifest.frames[index];
        frame.anchor.y = attackBaseline(rgba, canvas.width, frame);
      }
    }
    for (const f of manifest.frames) outlines.set(f, outline(rgba, canvas.width, f));
  }
  // 2P 팔레트 시트는 같은 크기·같은 프레임 좌표를 전제한다. 어긋나면 아예 쓰지 않는다.
  let p2: SpriteAssets['p2'];
  if (manifest.p2Image) {
    const alt = await loader.loadImage(`${ROOT}${folder}/${manifest.p2Image}`);
    if (alt && alt.naturalWidth === image.naturalWidth && alt.naturalHeight === image.naturalHeight) p2 = alt;
  }
  const bite = folder === 'trex' ? await loader.loadImage(`${ROOT}trex/bite.png`) : null;
  if (!p2 || (folder === 'trex' && !bite)) throw new Error('도트 팔레트 또는 턱 누락');
  if (ctx && bite) {
    canvas.width=bite.naturalWidth; canvas.height=bite.naturalHeight;
    ctx.drawImage(bite,0,0);
    jawPixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  }
  return { manifest, image, p2, outlines, pixels, jawPixels, bite: bite ?? undefined };
}

/** 때리는 끝점에서 차례로 확인할 자리(뒤로, 아래로. 아트 px). */
const WEAPON = [[0, 0], [0, 6], [4, 12], [8, 18], [8, 24], [-7, 0], [-7, 10], [14, 6]] as const;

/**
 * 12종 도트 대전 화면.
 * 실제 Match를 그대로 그리고, 그림만 갈아 끼운다 — 판정·피해·사거리·이동은 건드리지 않는다.
 */
export class SpriteStage {
  private readonly byCharacter = new Map<string, string>();
  private readonly species = new Map<string, SpriteAssets>();
  private readonly pendingLoad = new Map<string, Promise<SpriteAssets | null>>();
  private readonly clocks = [new SpriteClock(), new SpriteClock()];
  private readonly poses = new Map<Fighter, Pose>();
  private readonly contacts = new Map<number, { x: number; y: number }>();

  contact(player: number) { return this.contacts.get(player); }
  private sampled=false;
  private readonly masks=new Map<string,Mask>();
  bindCollision(match:Match){
    match.flightContact=(shot,target)=>{
      const p=this.poses.get(target);
      return p && projectileInk(shot,p,target.hurtbox(),this.masks.get(shot.spec.sprite??''));
    };
    match.strikeContact=target=>{
      const p=this.poses.get(target),tip=this.contact(target.player),h=target.hurtbox();
      if(!p||!tip)return;
      // 뿔과 꼬리에는 두께가 있다. 끝점이 머리 위나 목 틈으로 지나가면 바로 아래 몸통까지 확인한다.
      for(const [back,down] of WEAPON){
        const x=tip.x+Math.sign(tip.x-target.x)*back*PIXEL_ART_SCALE,y=tip.y+down*PIXEL_ART_SCALE;
        if(x>=h.left&&x<=h.right&&y>=h.top&&y<=h.bottom&&inkAt(p,x,y))return {x,y};
      }
      return undefined;
    };
  }
  sampleMotion(match:Match) {this.prepare(match);this.sampled=true;}

  private readonly trails = [new DashTrail(), new DashTrail()];
  /** 특수기 게이지가 가득 찬 뒤 흐른 틱(0이면 기가 없다). */
  private readonly aura = [0, 0];

  private pan = 0;
  get cornerPan(): number { return this.pan; }

  private impactRoots: number[] = [];

  // Only the presentation poses move. Keep the collision sample intact during
  // the freeze, then ease from its anchors to two distinct landing spots.
  private stageResult(match: Match): void {
    const pair = match.fighters.map(f => this.poses.get(f));
    const [a, b] = pair;
    if (!a || !b) return;
    // 시간이 다 된 라운드는 판정이 난 다음부터 벌려 세운다.
    const age = match.phaseFrames - (match.timedOut ? TIME_UP_FRAMES : 0);
    if (age <= 0 || !this.impactRoots.length) {
      this.impactRoots = [a.x, b.x];
      return;
    }
    const [x, y] = this.impactRoots;
    const side = x === y ? (a.dir ?? 1) : Math.sign(y - x);
    const reach = (p: Pose, player: 0 | 1) => {
      const { frames, clips } = p.assets.manifest;
      const shown = match.roundWinner === player ? clips.victory.frames
        : match.timedOut ? CROUCH_FRAMES[match.fighters[player].data.id] : clips.down.frames;
      return Math.max(...shown.map(i => {
        const f = frames[i];
        return Math.max(f.anchor.x, f.w - f.anchor.x);
      })) * PIXEL_ART_SCALE;
    };
    const gap = reach(a, 0) + reach(b, 1) + 40;
    const extra = Math.max(0, gap - side * (b.x - a.x));
    // Leave the fallen fighter near the hit and let the attacker spring back.
    const share = match.roundWinner === null || match.timedOut ? .5 : match.roundWinner === 0 ? .9 : .1;
    const t = Math.min(1, age / 13);
    const ease = 1 - (1 - t) ** 3;
    a.x = x + (a.x - side * extra * share - x) * ease;
    b.x = y + (b.x + side * extra * (1 - share) - y) * ease;
  }

  // Constrain the shared world transform, including shake. Trim only the
  // extra zoom if the two drawings would otherwise exceed the viewport.
  finishCamera(width: number, height: number, floor: number, dx: number, dy: number, requested: number) {
    if (this.poses.size !== 2) return;
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const p of this.poses.values()) {
      const f = p.frame, s = PIXEL_ART_SCALE;
      const flip = (p.dir ?? 1) * (p.assets.manifest.facing === 'right' ? 1 : -1);
      const cos = Math.cos(p.lean ?? 0), sin = Math.sin(p.lean ?? 0);
      for (const u of [-f.anchor.x, f.w - f.anchor.x]) for (const v of [-f.anchor.y, f.h - f.anchor.y]) {
        const x = p.x + s * flip * (u * cos - v * sin);
        const y = floor + p.y + s * (v * cos + u * sin - (p.sole ?? 0));
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
    }
    const pad = 20, hud = 96;
    const zoom = Math.max(1, Math.min(requested, (width - 2 * pad) / (right - left),
      (height - hud - 2 * pad) / (bottom - top)));
    const fit = (v: number, lo: number, hi: number) => lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v));
    return { zoom, x: fit(dx, pad - left * zoom, width - pad - right * zoom),
      y: fit(dy, hud + pad - top * zoom, height - pad - bottom * zoom) };
  }

  private updatePan(): void {
    const width = PIXEL_VIEW_W * PIXEL_ART_SCALE;
    let left = width, right = width;
    for (const [fighter, pose] of this.poses) {
      // The grip snaps the victim onto the mouth/horn for a few ticks.
      // Hold the previous framing rather than tracking this temporary root.
      if (fighter.heldBy) return;
      const rear = reactionReach(pose.assets);
      if (fighter.facing === 1) left = Math.min(left, fighter.x - rear);
      else right = Math.min(right, width - fighter.x - rear);
    }
    // Ease in over the last part of the approach, not on the first hit.
    // At opposite walls share scarce space instead of favouring one seat.
    const pressure = (gap: number) => Math.max(0, 128 - gap) / 2;
    const target = Math.round((pressure(left) - pressure(right)) / PIXEL_ART_SCALE) * PIXEL_ART_SCALE;
    const step = 2 * PIXEL_ART_SCALE;
    this.pan += Math.max(-step, Math.min(step, target - this.pan));
  }

  private prepare(match: Match): void {
    this.poses.clear();
    this.contacts.clear();
    for (const f of match.fighters) {
      const assets = this.species.get(this.folderFor(f) ?? '');
      if (!assets || !f.duel) continue;
      const clock = this.clocks[f.player];
      const sample = sampleFighter(assets.manifest, f, clock);
      const { frames, clips } = assets.manifest;
      const p: Pose = { assets, frame: frames[sample.frame], x: f.x, y: f.y, dir:f.facing };
      const other = match.fighters[1 - f.player];
      if (f.state === 'hit' && f.onGround) {
        const age = clock.read(f).tick;
        // Take the impact in place before the head snaps back out of reach.
        const followUp = other.attack?.move.script?.hits?.some(h => h.from > other.attack!.frame);
        if (f.hitstopFrames > 0 || age === 0 || followUp) p.frame = frames[clips.idle.frames[0]];
        else p.frame = frames[clips.hit.frames[age <= 5 ? 0 : 1]];
      } else if (f.state === 'hit' && !f.onGround && f.y < -48) {
        // Some flail cells already contain a jump offset. Use the compact
        // tumble at altitude, with the trajectory coming from physics only.
        const compact = clips.flail.frames.map(i => frames[i]).reduce((a,b) => a.h < b.h ? a : b);
        p.frame = compact;
        p.y += (compact.anchor.y - compact.h) * PIXEL_ART_SCALE;
      } else if (f.shoveFrames > 0) {
        // 밀쳐내기: 약공격으로 내지른 자세로 몸을 앞으로 내민다.
        p.frame = frames[clips.light.frames[5]];
        p.x += f.facing * Math.min(6, f.shoveFrames) * PIXEL_ART_SCALE;
      } else if (isCrouched(f)) {
        p.frame = frames[crouchFrame(f.data.id, clock.crouchTick)];
        if (f.state === 'guard') p.x -= f.facing * Math.ceil(f.guardFrames / 3) * PIXEL_ART_SCALE;
      } else if (f.state === 'guard') {
        p.x -= f.facing * Math.ceil(f.guardFrames / 3) * PIXEL_ART_SCALE;
      } else if (f.heldBy?.data.id === 'tyrannosaurus') {
        // Fixed grip on the chest instead of cycling through unrelated airborne silhouettes.
        p.frame = frames[clips.flail.frames[0]];
      }
      dashPose(f, p);
      bracePose(f, p);
      dizzyPose(f, p);
      this.poses.set(f, p);
    }
    // Wind-down and counter stances supply the pose that incoming attacks
    // actually see. Resolve these first regardless of controller assignment.
    const priority=(f:Fighter)=>f.recovering?0:f.attack?.move.script?.counter?1:2;
    for (const f of [...match.fighters].sort((a,b)=>priority(a)-priority(b))) {
      const d = match.fighters[1 - f.player], p = this.poses.get(f), target = this.poses.get(d);
      if (!p || !target || f.state !== 'attack' || !f.attack?.move.script) continue;
      const { frame, move } = f.attack;
      if (move.id === 'rise') {
        // Dip before contact and follow through upwards in whole art pixels.
        const lift = frame < 9 ? -3 * Math.sin(Math.PI * frame / 9)
          : 18 * Math.sin(Math.PI * Math.min(1, (frame - 9) / 19));
        p.y -= Math.round(lift) * PIXEL_ART_SCALE;
      }
      const point = strike(f, d, p, target);
      divePose(f, p);
      if (point) this.contacts.set(d.player, point);
    }
    for (const pose of this.poses.values()) ceiling(pose);
    for (const f of match.fighters) {
      const d = match.fighters[1 - f.player], p = this.poses.get(f), target = this.poses.get(d);
      if (!p || !target) continue;
      const at = grabPose(f, d, p, target) ?? flightPose(d, target);
      if (at) this.contacts.set(d.player, at);
    }
  }
  private readonly panel = document.createElement('section');
  private readonly status = document.createElement('p');
  private readonly diagnostics = document.createElement('p');
  private readonly effectsInput = document.createElement('input');
  private readonly preview = document.createElement('canvas');
  private readonly previewCaption = document.createElement('p');
  private readonly poseSpecies = document.createElement('select');
  private readonly poseState = document.createElement('select');
  /** 캐릭터 확대 배율. 아트 1px = 화면 4px 고정 — 배경과 같은 격자다. */
  private readonly spriteScale = PIXEL_ART_SCALE;
  private poseFacing: 1 | -1 = 1;
  private poseStep = 0;
  private readonly background: PixelBackground;
  /** 이야기에서 눈이 오던 판이면 싸울 때도 눈을 내린다. */
  snow = false;
  private round = 0;
  /** 동종 미러 경기인가 — 이때만 발밑 링·머리 마커를 그린다(판정·타점은 건드리지 않는다). */
  private mirror = false;
  private disposed = false;

  constructor(private readonly loader: AssetLoader) {
    this.background = new PixelBackground(loader);
    this.buildPanel();
    // 관찰 패널은 개발 서버에서 ?panel=1일 때만 보인다.
    if (!import.meta.env.DEV || new URLSearchParams(location.search).get('panel') !== '1') {
      this.panel.style.display = 'none';
    }
    void this.boot();
  }

  get effects(): boolean { return this.effectsInput.checked; }

  async prime(match: Match) {
    await Promise.all(shotNames.map(async name=>{
      const img=await this.loader.loadImage(name);
      if(!img)throw Error('탄체 누락: '+name);
      const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
      const g=canvas.getContext('2d')!;g.drawImage(img,0,0);
      this.masks.set(name,g.getImageData(0,0,canvas.width,canvas.height));
    }));
    this.bindCollision(match);
    const index = await loadIndex(this.loader);
    if (!index) throw new Error('도트 목록 누락');
    await Promise.all(match.fighters.map(async f => {
      const folder = Object.keys(index.species).find(k => index.species[k].character === f.data.id);
      if (!folder) throw new Error('도트 종 누락');
      this.byCharacter.set(f.data.id, folder);
      this.species.set(folder, await loadSpecies(this.loader, folder));
    }));
    this.step(match, [true, true]);
  }

  private buildPanel(): void {
    this.panel.setAttribute('aria-label', '12종 도트 스프라이트 관찰판');
    this.panel.style.cssText = 'position:fixed;right:8px;top:8px;z-index:22;width:400px;max-height:78vh;overflow:auto;'
      + 'padding:12px;background:#101820ee;color:#fff;font:13px/1.5 system-ui;border:1px solid #637888;border-radius:8px';
    const title = document.createElement('strong');
    title.textContent = '12종 도트 스프라이트 · 개발 관찰판';
    // 검수 캡처용: 패널을 한 줄로 접어 화면을 가리지 않게 한다.
    const collapse = document.createElement('button');
    collapse.textContent = '패널 접기';
    collapse.style.cssText = 'float:right;font-size:11px';
    collapse.onclick = () => {
      const folded = this.panel.dataset.folded === '1';
      this.panel.dataset.folded = folded ? '0' : '1';
      for (const child of Array.from(this.panel.children) as HTMLElement[]) {
        if (child === collapse) continue;
        // hidden 속성만으로는 flex/grid 인라인 스타일에 밀리므로 display도 함께 끈다.
        child.hidden = !folded;
        if (folded) child.style.removeProperty('display');
        else child.style.display = 'none';
      }
      collapse.textContent = folded ? '패널 접기' : '패널 펴기';
      this.panel.style.width = folded ? '400px' : '190px';
    };
    const spec = document.createElement('p');
    spec.style.cssText = 'margin:6px 0;color:#9fb4c6;font-size:12px';
    spec.textContent = '셀 502×304 · 발 기준 y=298 · 기준 x=251 · 아트 1px = 화면 4px 고정 · 부위 조합 없음 · 프레임별 맞춤/회전 없음';

    const scaleNote = document.createElement('p');
    scaleNote.style.cssText = 'margin:2px 0;color:#cfe3f2;font-size:12px';
    scaleNote.textContent = `배율 4px 고정 · 캐릭터·배경 같은 격자 · 창 ${PIXEL_VIEW_W}×${PIXEL_VIEW_H}아트px`;
    const effectLabel = document.createElement('label');
    this.effectsInput.type = 'checkbox';
    // 기본값 켜짐: 끄면 그림만 남는다.
    // (이 값이 꺼져 있으면 BattleScene이 피격음·진동·흔들림·컷인·KO 슬로를 통째로 건너뛴다.)
    this.effectsInput.checked = true;
    effectLabel.append(this.effectsInput, ' 연출/흔들림/이펙트 켜기');

    const table = document.createElement('table');
    table.style.cssText = 'border-collapse:collapse;font-size:11px;margin:6px 0;width:100%';
    table.innerHTML = '<thead><tr><th style="text-align:left">상태</th><th>아티스트 클립</th><th>프레임</th></tr></thead>';
    const tbody = document.createElement('tbody');
    for (const state of SPRITE_STATES) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${STATE_LABELS[state]}</td><td style="color:#9fb4c6">${ART_CLIPS[state]}</td><td data-clip="${state}" style="text-align:center">-</td>`;
      tbody.append(tr);
    }
    table.append(tbody);

    const poseLabel = document.createElement('p');
    poseLabel.textContent = '자세 관찰 (실전 판정과 별개)';
    poseLabel.style.cssText = 'margin:8px 0 2px;font-weight:600';
    for (const folder of FOLDER_ORDER) {
      const option = document.createElement('option');
      option.value = folder; option.textContent = FOLDER_LABEL[folder] ?? folder; this.poseSpecies.append(option);
    }
    for (const state of SPRITE_STATES) {
      const option = document.createElement('option');
      option.value = state; option.textContent = STATE_LABELS[state]; this.poseState.append(option);
    }
    this.poseState.value = 'walk';
    this.poseSpecies.onchange = () => { this.ensure(this.poseSpecies.value); this.refreshClipTable(); };
    const flip = document.createElement('button');
    flip.textContent = '방향 반전';
    flip.onclick = () => { this.poseFacing = this.poseFacing === 1 ? -1 : 1; };
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:6px;margin:4px 0';
    row.append(this.poseSpecies, this.poseState, flip);

    // 자세 관찰용 확대판: 480×270 창의 2배(960×540). 실전 배율(4px)은 위 게임 화면에서 본다.
    this.preview.width = 960; this.preview.height = 540;
    this.preview.style.cssText = 'display:block;background:#253140;image-rendering:pixelated;width:100%';
    const viewport = document.createElement('div');
    viewport.style.cssText = 'overflow:auto;max-height:320px';
    viewport.append(this.preview);

    this.status.textContent = '아트 확인 중';
    this.panel.append(title, collapse, spec, scaleNote, effectLabel, this.status, this.diagnostics, table,
      poseLabel, row, this.previewCaption, viewport);
    document.body.append(this.panel);
  }

  private async boot(): Promise<void> {
    try {
      const raw = await loadIndex(this.loader);
      if (!raw) throw new Error('dev-art/species/index.json이 없습니다.');
      for (const [folder, entry] of Object.entries(raw.species)) this.byCharacter.set(entry.character, folder);
      const total = Object.values(raw.species).reduce((n, s) => n + (s.frames ?? 0), 0);
      this.status.textContent = `${Object.keys(raw.species).length}종 ${total}장 준비 · 판정/피해/사거리는 기존 값 그대로`;
      this.ensure(this.poseSpecies.value);
    } catch (error) {
      this.status.textContent = `아트 미연결 — ${error instanceof Error ? error.message : '파일 확인 실패'}`;
    }
    this.refreshClipTable();
  }

  private refreshClipTable(): void {
    const selected = this.poseSpecies.value;
    const assets = this.species.get(selected);
    for (const cell of this.panel.querySelectorAll<HTMLElement>('[data-clip]')) {
      const state = cell.dataset.clip as SpriteState;
      const clip = assets?.manifest.clips[state];
      cell.textContent = clip ? `${clip.frames.length}장 / ${clip.ticks.reduce((a, b) => a + b, 0)}틱` : '-';
    }
  }

  /** 매치에 필요한 종만 그때그때 받는다. */
  private ensure(folder: string): SpriteAssets | null {
    const loaded = this.species.get(folder);
    if (loaded) return loaded;
    if (!this.pendingLoad.has(folder)) {
      const promise = loadSpecies(this.loader, folder)
        .then((assets) => {
          if (!this.disposed) { this.species.set(folder, assets); this.refreshClipTable(); }
          return assets;
        })
        .catch((error: unknown) => {
          this.status.textContent = `아트 미연결 — ${error instanceof Error ? error.message : '알 수 없는 오류'}`;
          return null;
        })
        .finally(() => { this.pendingLoad.delete(folder); });
      this.pendingLoad.set(folder, promise);
    }
    return null;
  }

  /**
   * 배율: 아트 1px = 화면 4px. 캔버스 폭이 창(480)의 정수배면 그 k를 쓰고, 아니면 4로 고정한다.
   * 어느 쪽이든 정수만 나온다 — 소수 배율로 리샘플하는 경로는 없다.
   */
  private scaleFor(g: CanvasRenderingContext2D): number {
    return pixelScaleFor(g.canvas.width) ?? this.spriteScale;
  }

  private folderFor(fighter: Fighter): string | null {
    return this.byCharacter.get(fighter.data.id) ?? null;
  }

  step(match: Match, frozen: readonly boolean[]): void {
    this.mirror = match.mirrorMatch;
    if (this.round !== match.roundNumber) {
      this.round = match.roundNumber;
      this.pan = 0;
      this.clocks.forEach((c) => c.reset());
      this.trails.forEach((t) => t.clear());
    }
    match.fighters.forEach((f, i) => {
      this.clocks[i].step(f, frozen[i]);
      const folder = this.folderFor(f);
      if (folder) this.ensure(folder);
    });
    if(!this.sampled)this.prepare(match);
    this.sampled=false;
    match.fighters.forEach((f, i) => { this.aura[i] = f.isMeterFull() && f.state !== 'down' ? this.aura[i] + 1 : 0; });
    match.fighters.forEach((f, i) => { if (!frozen[i]) this.trails[i].step(f, this.poses.get(f)); });
    if (match.phase === 'roundOver') this.stageResult(match);
    else this.impactRoots = [];
    this.updatePan();
    if (this.panel.style.display === 'none') return;
    this.poseStep++;
    this.drawPreview();

    this.diagnostics.style.whiteSpace = 'pre-line';
    this.diagnostics.textContent = match.fighters.map((f, i) => {
      const folder = this.folderFor(f);
      const assets = folder ? this.species.get(folder) : null;
      if (!assets) return `${i + 1}P ${f.data.id} · 아트 대기 · 임시 도형`;
      const sample = sampleFighter(assets.manifest, f, this.clocks[i]);
      // 렌더 키(아트 bbox×4)와 판정 키(displayHeight)를 나란히 보여 준다 — 표 없이 판정을 흔들지 않기 위한 표시.
      const art = f.data.artHeight, key = f.data.displayHeight;
      const ratio = key ? `${((art - key) / key * 100 >= 0 ? '+' : '')}${((art - key) / key * 100).toFixed(1)}%` : '-';
      return `${i + 1}P ${f.data.id} · ${STATE_LABELS[sample.state]} ${sample.step + 1}/${assets.manifest.clips[sample.state].frames.length}`
        + ` · HP ${f.health} · 그림 ${art} / 판정 ${key} (${ratio})`;
    }).join('\n');
  }

  private drawPreview(): void {
    const g = this.preview.getContext('2d');
    if (!g) return;
    const assets = this.species.get(this.poseSpecies.value);
    g.clearRect(0, 0, this.preview.width, this.preview.height);
    const groundY = 460;
    const previewScale = pixelScaleFor(this.preview.width) ?? 2;
    g.fillStyle = '#7c8d9c';
    g.fillRect(0, groundY, this.preview.width, 2);
    g.fillStyle = '#33414f';
    g.fillRect(480, 0, 1, this.preview.height);
    if (!assets) {
      this.previewCaption.textContent = `${this.poseSpecies.value}: 아트 로딩 중`;
      return;
    }
    const state = this.poseState.value as SpriteState;
    const clip = assets.manifest.clips[state];
    const step = clip.loop
      ? this.poseStep % clip.frames.length
      : Math.min(clip.frames.length - 1, Math.floor(this.poseStep / 8) % clip.frames.length);
    const frame = assets.manifest.frames[clip.frames[step]];
    drawSpriteFrame(g, assets, frame, 480, groundY, this.poseFacing, previewScale);
    this.previewCaption.textContent = `${assets.manifest.name} · ${STATE_LABELS[state]} ${step + 1}/${clip.frames.length} · `
      + `그림 ${frame.w}×${frame.h}원본 → 화면 ${frame.w * previewScale}×${frame.h * previewScale}px (배율 ${previewScale}) · 기준 x=251/y=298 고정`;
  }

  /** 도트 배경 3레이어. 레이어가 없으면 절차적 도트 배경으로 채운다. */
  renderBackground(g: CanvasRenderingContext2D, stage: string, groundY: number,
    focusX: number, width: number, height: number): void {
    this.background.snow = this.snow;
    if (this.background.render(g, stage, groundY, focusX, width, height, PARALLAX)) return;
    // 도트 레이어가 없는 경기장: 같은 격자·같은 시차의 절차적 도트 배경으로 통일한다
    // (그림체가 섞이지 않게 하는 것이 목적 — 사진 배경을 흐리게 깔지 않는다).
    renderDotBackdrop(g, { id: stage, groundY, placeholderColor: stageTint(stage) }, focusX, width, height);
  }

  /**
   * 캐릭터 한 명을 그린다.
   * 그림이 아직 없거나 프레임을 못 고르면 임시 도형만 그리고 끝낸다 —
   * 부위를 조립해 그리는 경로는 만들지 않는다(확정 2026-10-29).
   */
  render(g: CanvasRenderingContext2D, fighter: Fighter, groundY: number): void {
    const pose = this.poses.get(fighter);
    const feetY = groundY + (pose?.y ?? fighter.y);
    g.save();
    g.translate((pose?.x ?? fighter.x)-fighter.x, 0);
    if (!diveDepth(fighter)) renderShadow(g, fighter, groundY);
    g.restore();
    if (pose) drawPool(g, fighter, pose.x, groundY);
    const folder = this.folderFor(fighter);
    const assets = folder ? this.species.get(folder) : null;
    if (!assets) {
      // 아트 준비 전: 파츠 대신 임시 도형. 준비되면 다음 프레임부터 전신 그림으로 바뀐다.
      renderPlaceholder(g, fighter, feetY);
      return;
    }
    const sample = sampleFighter(assets.manifest, fighter, this.clocks[fighter.player]);
    const show = pose ? showFor(fighter) : undefined;
    const frame = fallenFrame(assets.manifest, fighter, this.clocks[fighter.player])
      ?? (show && assets.manifest.frames[show.frame]) ?? pose?.frame ?? assets.manifest.frames[sample.frame];
    if (!frame) return;
    const scale = this.scaleFor(g);
    const color = fighter.useAlternatePalette ? PLAYER_COLORS.p2 : PLAYER_COLORS.p1;
    // 그림→판정 정합: 공격 중에는 접촉 프레임의 주둥이가 판정 앞끝에 닿도록 그림만 내민다.
    // 피해·사거리·상자 수치는 건드리지 않는다(마스터 조건).
    const move = fighter.state === 'attack' ? fighter.attack?.move : undefined;
    const contactArt = !pose && move ? contactOffsetArt(fighter, move, assets.manifest) : 0;
    const recoil = fighter.state === 'hit' ? -Math.round(fighter.reaction.torso.value * 2)
      : fighter.state === 'guard' ? -Math.ceil(fighter.guardFrames / 4) : 0;
    const drawX = pose ? pose.x + Math.round(show?.shift ?? 0) * scale * fighter.facing
      : fighter.x + (contactArt + recoil) * scale * fighter.facing;
    const lean = show ? Math.round(show.lean * 32) / 32 : pose?.lean;
    const sole = show && pose ? support({ ...pose, frame }, lean!) : pose?.sole;
    // 표식은 캐릭터 뒤(링)·앞(머리 마커)에 둔다. 미러가 아니면 그리지 않는다.
    // 링 72×10아트px, 위쪽을 접지선(=feetY)에 맞추고 두 발 중앙에 둔다.
    if (this.mirror) drawGroundRing(g, drawX, feetY, color, scale);
    // 2P는 포장 단계에서 뽑아 둔 팔레트 시트로 같은 프레임을 그린다(모양·크기 동일).
    for (const { pose: past, alpha } of this.trails[fighter.player].visible()) {
      g.save();
      g.globalAlpha *= alpha;
      drawSpriteFrame(g, past.assets, past.frame, past.x, groundY + past.y, past.dir ?? 1, scale, fighter.look, past.lean, past.sole);
      g.restore();
    }
    const diving = !!pose && diveDepth(fighter) > 0;
    if (diving) {
      // 물 아래로 내려간 몸은 보이지 않는다.
      g.save();
      g.beginPath();
      g.rect(drawX - 2000, groundY - 2000, 4000, 2000);
      g.clip();
    }
    if (this.aura[fighter.player] && !diving) {
      drawKiAura(g, pose?.assets ?? assets, frame, fighter.player, drawX, feetY, pose?.dir ?? fighter.facing, scale, lean ?? 0, sole ?? 0, this.aura[fighter.player]);
    }
    drawSpriteFrame(g, pose?.assets ?? assets, frame, drawX, feetY, pose?.dir??fighter.facing, scale, fighter.look, lean, sole);
    if (pose) drawDizzy(g, fighter, pose, groundY);
    if (diving) {
      g.restore();
      drawFoam(g, fighter, drawX, groundY);
    }
    if (show) {
      const [u, v] = onArt(uniqueTips.dilophosaurus_heavy[0], frame);
      drawCrestFlare(g, fighter, drawX + u * scale * fighter.facing, feetY + v * scale);
    }
    if (this.mirror) {
      const box = {
        left: drawX - frame.anchor.x * scale,
        top: feetY - frame.anchor.y * scale,
        right: drawX + (frame.w - frame.anchor.x) * scale,
        bottom: feetY + (frame.h - frame.anchor.y) * scale,
      };
      drawHeadMarker(g, box, fighter.facing, color, scale, markerShapeFor(fighter.useAlternatePalette));
    }
  }

  dispose(): void {
    this.disposed = true;
    this.background.dispose();
    this.species.clear();
    this.panel.remove();
  }
}

/**
 * 엔진의 시차 계수(확정 2026-10-29): 원경 0.25 / 중경 0.60 / 지면 1.00.
 * 지면이 1.00이어야 접지한 발이 지면 위를 미끄러지지 않는다(카메라 중심 = 두 캐릭터 중점).
 * 0.30이면 지면 텍스처가 캐릭터 이동의 30%만 따라가 발이 흘러 보인다.
 */
/** 배경 3레이어 시차 — 단일 출처는 PixelBackground.LAYER_PARALLAX(결과 화면도 같은 값을 쓴다). */
export const PARALLAX = LAYER_PARALLAX;

/** 경기장 대표색(절차적 도트 배경용). 데이터 stages.json의 placeholderColor를 쓴다. */
function stageTint(stage: string): string {
  const TINT: Record<string, string> = {
    desert: '#b98a4a', museum: '#6b6a7a', lagoon: '#2f7d86', snow: '#8fa8bd',
    cave: '#34386f', jungle_snow: '#4a7a8a', swamp: '#3f5b3c', meadow: '#6f9a4e', jungle: '#2f5d3a', volcano: '#6d3a2f',
  };
  return TINT[stage] ?? '#3f5b3c';
}

const FOLDER_ORDER = ['trex', 'trike', 'velo', 'spino', 'anky', 'stego', 'carno', 'pachy', 'theri', 'dilo', 'brachio', 'ptera'];
const FOLDER_LABEL: Record<string, string> = {
  trex: '티라노', trike: '트리케라', velo: '벨로키', spino: '스피노', anky: '안킬로', stego: '스테고',
  carno: '카르노', pachy: '파키', theri: '테리지노', dilo: '딜로포', brachio: '브라키오', ptera: '프테라',
};
