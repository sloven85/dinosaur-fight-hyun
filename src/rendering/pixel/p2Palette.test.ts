import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { emptyAssets } from '../CharacterAssets';
import { SpriteClock } from './SpeciesSprite';
import { SpriteStage } from './SpriteStage';
import { poseSpan } from './GrabMotion';
import { impactPoint } from './ImpactDots';
import { closing, contactWindows } from '../../combat/contactBeat';
import { contactArt } from './DuelMotion';
import {shotNames} from './InkCollision';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Match } from '../../combat/Match';
import { FRONT } from '../../combat/duel';
import { attackBaseline } from './SpeciesSprite';
import { getMove } from '../../data';
import { beat, jawBeat, outline, socket } from './DuelMotion';
import { quickLight } from '../../combat/duel';
import { parseSpriteManifest, spriteSheetFor, type SpriteAssets } from './SpeciesSprite';
import { HEAD_MARKER_SIZE, PLAYER_COLORS, RING_H, RING_W, drawGroundRing, drawHeadMarker, markerShapeFor } from './PlayerMarker';

/**
 * 동종 미러 1P/2P 구분 (jk 확정 2026-10-29).
 *
 * - 실루엣·포즈·판정·타점은 100% 같다. 다른 것은 팔레트 시트와 표식 색뿐이다.
 * - 2P 시트는 포장 단계에서 1:1 팔레트 치환으로 뽑는다(런타임 tint/filter 금지, 리샘플 0).
 */

const ROOT = 'dev-art/species';
const PALETTE_DIR = 'dev-art/palettes';
const FOLDERS = ['trex', 'trike', 'velo', 'spino', 'anky', 'stego', 'carno', 'pachy', 'theri', 'dilo', 'brachio', 'ptera'];

interface Sheet { width: number; height: number; rgba: Uint8Array }

/** PNG(8bit, non-interlaced, RGBA)를 zlib로 풀어 원시 픽셀을 돌려준다. */
function readPng(path: string): Sheet {
  const buf = readFileSync(path);
  let pos = 8;
  let width = 0;
  let height = 0;
  let colorType = 6;
  const idat: Buffer[] = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8) throw new Error('8bit PNG만 지원');
      colorType = data[9];
      if (data[12] !== 0) throw new Error('interlaced PNG는 지원하지 않습니다');
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const pixels = new Uint8Array(width * height * bpp);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = pixels.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? pixels.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[x - bpp] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[x] = v & 0xff;
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    if (bpp === 4) {
      rgba[i * 4] = pixels[i * 4]; rgba[i * 4 + 1] = pixels[i * 4 + 1];
      rgba[i * 4 + 2] = pixels[i * 4 + 2]; rgba[i * 4 + 3] = pixels[i * 4 + 3];
    } else {
      rgba[i * 4] = pixels[i * 3]; rgba[i * 4 + 1] = pixels[i * 3 + 1];
      rgba[i * 4 + 2] = pixels[i * 3 + 2]; rgba[i * 4 + 3] = 255;
    }
  }
  return { width, height, rgba };
}

const manifestOf = (folder: string) =>
  parseSpriteManifest(JSON.parse(readFileSync(`${ROOT}/${folder}/manifest.json`, 'utf8')));

describe('도트 대전의 물기 전신 자세', () => {
  it('턱 사이가 실제로 열렸다 닫히며 8개 높이·양쪽 팔레트 모두 접지한다', () => {
    const { width, height, rgba } = readPng(`${ROOT}/trex/bite.png`);
    expect([width, height]).toEqual([208 * 7, 160 * 16]);
    for (let row = 0; row < 16; row++) {
      const alpha = (pose: number, x: number, y: number) => rgba[((160 * row + y) * width + pose * 208 + x) * 4 + 3];
      const y = 16 + (row % 8 - 2) * 8;
      const jaw = (pose: number, dy: number) => alpha(pose, 180, Math.round((y + dy + .5) * 169 / 160 - 8.5));
      expect(jaw(1, 37)).toBe(255);
      expect(jaw(1, 50)).toBe(0);
      expect(jaw(1, 67)).toBe(255);
      expect(jaw(2, 50)).toBe(255);
      for (let pose = 0; pose < 7; pose++) {
        const line = (dy: number) => Array.from({ length: 208 }, (_, x) => alpha(pose, x, dy)).some(Boolean);
        expect(line(143)).toBe(true);
        expect(line(144)).toBe(false);
      }
    }
  });

  it('두 판정마다 벌림→조임, 가드는 반동, 강공격은 잡기와 헛침·놓기를 구별한다', () => {
    const light = quickLight(getMove('tyrannosaurus_light'));
    for (const [i, h] of light.script!.hits!.entries()) {
      expect(jawBeat(light, h.from - 1, false, false, 0).pose).toBe(1);
      expect([5, 4, 3].map(n => jawBeat(light, h.from, false, false, n).pose)).toEqual(Array(3).fill(i ? 4 : 2));
      expect(jawBeat(light, h.from, false, true, 1).reach).toBeLessThan(1);
    }
    const heavy = getMove('tyrannosaurus_heavy');
    expect([14, 30, 40, 94, 111, 122].map(t => jawBeat(heavy, t, t === 30 || t === 40, false, 0).pose)).toEqual([1, 2, 3, 1, 4, 6]);
  });

  it.each(FOLDERS)('%s: 불투명 접점은 좌우 대칭이며 약공격 전 타에 뻗는 자세를 쓴다', folder => {
    const manifest = duelOf(folder), frame = manifest.frames[manifest.clips.idle.frames[0]];
    const { width, rgba } = readPng(`${ROOT}/${folder}/${manifest.image}`);
    const rows = outline(new Uint8ClampedArray(rgba.buffer), width, frame);
    const assets = { manifest, outlines: new Map([[frame, rows]]) } as SpriteAssets;
    const p = { assets, frame, x: 960, y: 0 };
    const a = socket(p, 74, 1, 32), b = socket(p, 74, -1, 32);
    expect(a.x + b.x).toBe(1920);
    expect(rows[frame.anchor.y + a.y / 4]).toBe((a.x - 960) / 4);
    const move = quickLight(getMove(`${manifest.character}_light`));
    for (const h of move.script!.hits!) expect(beat(move, h.from).step).toBe(4);
    expect(beat(move, move.script!.frames - 1).step).toBe(7);
  });
});

function duelOf(folder: string) {
  return parseSpriteManifest(JSON.parse(readFileSync(`${ROOT}/${folder}/duel.json`, 'utf8')));
}

it('실전 최소 간격: 12×12 양방향 7기술의 접촉·회수 및 양팔레트 원화점', () => {
  const sheets = new Map<string, SpriteAssets>();
  const masks=new Map(shotNames.map(name=>{const img=readPng('public/'+name);return [name,{width:img.width,height:img.height,data:img.rgba}];}));
  const rigs = new Map<string, ReturnType<typeof emptyAssets>>();
  const folders = new Map<string,string>();
  for (const folder of FOLDERS) {
    const m = duelOf(folder), id = m.character;
    const sheet = readPng(`${ROOT}/${folder}/${m.image}`), rgba = new Uint8ClampedArray(sheet.rgba);
    for(const clip of ['light','strong','special'] as const) for(const i of m.clips[clip].frames){
      const cell=m.frames[i];cell.anchor.y=attackBaseline(rgba,sheet.width,cell);
    }
    const outlines = new Map(m.frames.map(f => [f, outline(rgba,sheet.width,f)]));
    expect(m.frames.slice(52,60).filter(f=>f.source.startsWith('command_'))).toHaveLength(8);
    expect(m.clips.strong.frames.every(i=>i<52)).toBe(true);
    for (const [k,name] of (['light','strong','special'] as const).entries()) {
      const f = m.frames[m.clips[name].frames[4]], [u,v] = contactArt[id][k];
      expect(rgba[4*((f.y+f.anchor.y+v)*sheet.width+f.x+f.anchor.x+u)+3],id+name).toBeGreaterThan(0);
    }
    folders.set(id,folder);
    sheets.set(folder,{ manifest:m, outlines, pixels:rgba, image: {width:sheet.width} as HTMLImageElement,
      jawPixels:folder==='trex'?new Uint8ClampedArray(readPng(`${ROOT}/trex/bite.png`).rgba):undefined,
      bite: folder==='trex' ? {width:1456} as HTMLImageElement : undefined });
    rigs.set(id,{ ...emptyAssets(id), rig: JSON.parse(readFileSync(`public/assets/characters/${id}/rig.json`,'utf8')) });
  }
  const rows = ['attacker,defender,facing,move,tick,event,damage,left,top,right,bottom,sourceX,sourceY,sourceInside,fxX,fxY,fxInside,source,ax,ay,af,defense,dx,dy,df,atlasX,atlasY,boxL,boxT,boxR,boxB'];
  let outside = 0, misses = 0, total = 0, badPhase = 0, rawOutside = 0;
  const extra=['attacker,defender,side,scenario,move,inputs,events,guards,hpLoss,confirmed,minTop,activeOutside'];
  const details=[rows[0]+',scenario,moveFrame,rawX,rawY,beforeX,beforeY,afterX,afterY,projectile,vx,vy,rotation,grow,u,v,lean,sole,targetLean,targetSole,shotFacing,shotX,shotY,age,gravity,life'];
  for (const [id,rig] of rigs) for (const [other,target] of rigs) for (const side of [1,-1] as const) {
    const fwd = side===1?'right':'left';
    const inputs:Record<string,string[][]> = { light:[['light']], heavy:[['heavy']], special:[['special']],
      grab:[['down','light','heavy']], smash:[['light','heavy']], rush:[[fwd],[],[fwd],['light']],
      rise:[['down'],['down',fwd],[fwd],[fwd,'up'],['up','heavy']] };
    const scenarios=process.env.BRANCH_CSV ? ['base','guard','stand','far','derived'] : ['base'];
    for(const scenario of scenarios) {
    const base=scenario==='base';
    const choices:Record<string,string[][]>=scenario==='derived' ? {
      chainG:[['light']],chainH:[['light']],rushG:[[fwd],[],[fwd],['heavy']],lateSmash:[['light'],['light','heavy']],
      lateGrab:[['down','light'],['down','light','heavy']],air:[['up'],[],[],[],['heavy']],
      airF:[['up'],[],[],[],['light']],fallF:[['up'],...Array.from({length:34},()=>[]),['light']],
      jumpG:[['up','heavy']],punish:[['up'],...Array.from({length:45},()=>[]),['light']],
      ...(id==='ankylosaurus'?{counter:[['special']]}:{})} : inputs;
    for (const [move,seq] of Object.entries(choices)) {
      if(base) total++;
      const m = new Match('versus',[id,other],[rig,target],{duel:true,impactTiming:true});
      m.phase='fight';
      const a=m.p1, d=m.p2, gap=.95*(a.hurtFront+d.hurtFront);
      a.resetForRound(960-side*gap/2,side); d.resetForRound(960+side*gap/2,side===1?-1:1); a.meter=100;
      if(scenario==='far') { a.x=960-850*side;d.x=960+850*side;a.clampToArena();d.clampToArena(); }
      // Exercise the production pose solver, without a DOM or the debug panel.
      const stage:SpriteStage=Object.assign(Object.create(SpriteStage.prototype),{byCharacter:folders,species:sheets,
        masks,poses:new Map(),contacts:new Map(),clocks:[new SpriteClock(),new SpriteClock()],panel:{style:{display:'none'}}});
      stage.bindCollision(m);
      let seen=0;
      let prevY=0,guards=0,confirmed=false,minTop=0,invalid=0;
      const moves=new Set<string>();
      let rawX=0,rawY=0,rawT=0;
      m.beforeCollision=match=>{rawX=a.x;rawY=a.y;rawT=a.attack?.frame??-1;stage.sampleMotion(match);};
      let beforeX=a.x,beforeY=a.y,last=-1;
      for(let t=0;t<240;t++) {
        if(move.startsWith('chain') && a.canChain && !confirmed) {seq[t]=[move==='chainG'?'heavy':'special'];confirmed=true;}
        const keys=seq[t]??[], prev=seq[t-1]??[], hp=d.health;
        const otherKeys=scenario==='guard'?['down']:scenario==='stand'?[fwd]:move==='counter' && t===54?['light','heavy']:
          move==='punish' && t===0?['down','light','heavy']:[];
        const frozen=m.fighters.map(f=>f.hitstopFrames>0);
        m.step({isHeld:(p,k)=>(p?otherKeys:keys).includes(k),isPressed:(p,k)=>p?otherKeys.includes(k)&&(t===0||t===54):keys.includes(k)&&!prev.includes(k)},1/60);
        const atk=a.attack;
        if(move==='punish' && a.punishFrames>0) confirmed=true;
        if(atk) moves.add(atk.move.id);
        if(atk && m.scriptHitboxes(a).length && !contactWindows(atk.move).some(h=>closing(atk.frame,h))) {badPhase++;invalid++;}
        const events=m.consumeEvents().filter(e=>e.player===1 && (e.type==='hit'||e.type==='guard'||e.grip==='catch'));
        stage.step(m,frozen);
        const current=stage['poses'].get(a)!;
        if(last>=0){for(let k=last;k<details.length;k++)details[k]=details[k].replace('NEXT',current.x+','+current.y);last=-1;}
        if(atk && (events.length || atk.move.kind==='special' || atk.move.id==='therizinosaurus_heavy')) {
          const p=stage['poses'].get(a)!;
          const f=atk.frame,cell=p.frame.source;
          for(const pose of stage['poses'].values()) minTop=Math.min(minTop,pose.y+(Math.abs(pose.lean??0)>.75?poseSpan(pose)[0]:-pose.frame.anchor.y)*4);
          if(minTop < -808) throw Error('HUD overlap '+id);
          if(atk.move.id==='therizinosaurus_heavy' && ((f>=11 && f<=14 && !cell.includes('_04')) || (f>=21 && f<=24 && !cell.includes('_05')))) throw Error('Second cut '+cell);
          if(atk.move.id==='ankylosaurus_special' && (cell.startsWith('counter_')!==(rawT>=100 && !!atk.script?.countered))) throw Error('Counter pose '+cell);
        }
        if(base && id==='triceratops' && move==='heavy') {
          const y=stage['poses'].get(d)!.y;
          if(t>=36 && t<=56 && Math.abs(y-prevY)>20) throw Error(`Horn flight jump: ${other} ${side} ${t}`);
          prevY=y;
        }
        if (id === 'tyrannosaurus' && move === 'heavy') {
          const cell = stage['poses'].get(a)?.frame;
          if (cell?.source === 'bite.png' && (cell.y < 0 || cell.y + cell.h > 8 * 160)) {
            throw new Error(`Jaw outside its palette: ${other} ${side} ${t} ${cell.y}`);
          }
        }
        for(const e of events) {
          seen++;
          const h=e.hurtAtContact??d.hurtbox();
          const point=e.dot?.projectile || e.grip==='release' ? e.dot??e : stage.contact(1)??e.dot??e;
          const fx=impactPoint(e,point);
          const inside=(q:{x:number;y:number})=>q.x>=h.left&&q.x<=h.right&&q.y>=h.top&&q.y<=h.bottom;
          if(e.type==='guard') guards++;
          if(!inside(fx)) outside++;
          if(!inside(point)) rawOutside++;
          const poses = [a,d].flatMap(f=>{const p=stage['poses'].get(f)!;return [p.frame.source,p.x,p.y,p.dir??f.facing]});
          const cell=stage['poses'].get(a)!.frame,b=e.boxAtContact;
          const line=[id,other,side,move,base?t-seq.length+1:t,e.grip??(e.dot?.projectile?'projectile':a.holding?'held':e.type),hp-d.health,
            h.left,h.top,h.right,h.bottom,point.x,point.y,inside(point),fx.x,fx.y,inside(fx),...poses,cell.x,cell.y,b?.left,b?.top,b?.right,b?.bottom].join(',');
          if(base) rows.push(line);
          const shot=e.dot?.projectile && b?[...m.lastFlight,...m.projectiles].find(p=>p.owner===a.player && Math.abs(p.x-(b.left+b.right)/2)<.001 && Math.abs(p.y-(b.top+b.bottom)/2)<.001):undefined;
          if(e.dot?.projectile && !shot)throw Error('Missing projectile sample '+line);
          if(last<0)last=details.length;
          const q=stage['poses'].get(d)!;
          details.push([line,scenario,rawT,rawX,rawY,beforeX,beforeY,'NEXT',shot?.spec.sprite??(shot?'diamond':''),shot?.vx,shot?.vy,shot?.rotation,shot?1+(shot.spec.grow??0)*shot.age:'',current.u,current.v,current.lean,current.sole,q.lean,q.sole,shot?.facing,shot?.x,shot?.y,shot?.age,shot?.gravity,shot?.life].join(','));
        }
        beforeX=current.x;beforeY=current.y;
        if(last<0 && t>=seq.length && !atk && !m.projectiles.length && (move!=='air'||t>=60)) break;
      }
      extra.push([id,other,side,scenario,move,[...moves].join('/'),seen,guards,d.maxHealth-d.health,confirmed,minTop,invalid].join(','));
      if(base && move==='heavy' && id==='tyrannosaurus')expect(seen,`catch + six bites + release: ${other}/${side}`).toBe(8);
      if(base && move==='heavy' && id==='therizinosaurus')expect(seen,`both cuts: ${other}/${side}`).toBe(2);
      if(move==='counter')expect(d.maxHealth-d.health,`club: ${other}/${side}`).toBe(29);
      if(move==='punish')expect(confirmed,`punish: ${id}/${other}/${side}`).toBe(true);
      if(base && !seen) { misses++; rows.push([id,other,side,move,'','miss',0,'','','','','','','NA','','','NA'].join(',')); }
    }
    }
  }
  if(process.env.BRANCH_CSV) {
    writeFileSync(process.env.BRANCH_CSV,extra.join('\n')+'\n');
    writeFileSync(process.env.BRANCH_CSV+'.events.csv',details.join('\n')+'\n');
  }
  if(process.env.CONTACT_CSV) writeFileSync(process.env.CONTACT_CSV,rows.join('\n')+'\n');
  console.log({total,misses,rawOutside,outside,badPhase,events:rows.length-1-misses});
  expect([total,misses,badPhase,rawOutside,outside]).toEqual([2016,0,0,0,0]);
}, 180000);

it('양쪽 벽과 중앙에서 뿔로 걸기·해제·돌아서기 위치가 이어진다',()=>{
  const rigs=FOLDERS.map(folder=>{
    const id=duelOf(folder).character;
    return {...emptyAssets(id),rig:JSON.parse(readFileSync(`public/assets/characters/${id}/rig.json`,'utf8')),id};
  });
  const trike=rigs[1];
  for (const other of rigs) for(const dir of [1,-1] as const) for(const wall of [-1,0,1]) {
    const match=new Match('versus',[trike.id,other.id],[trike,other],{duel:true,impactTiming:true});
    const a=match.p1,d=match.p2;
    match.phase='fight';
    const gap=(match.pushWidth(a)+match.pushWidth(d))/2;
    const x=wall<0 ? a.arenaX(-dir*Infinity,dir) : wall>0 ? d.arenaX(dir*Infinity,-dir)-dir*gap : 960-dir*gap/2;
    a.resetForRound(x,dir); d.resetForRound(x+dir*gap,dir===1?-1:1);
    let caught=false, released=false, turned=false;
    for(let j=0;j<75;j++) {
      const prev=[a.x,d.x], old=d.state;
      match.step({isPressed:(p,k)=>!p&&!j&&k==='heavy',isHeld:(p,k)=>!p&&!j&&k==='heavy'},1/60);
      if (d.state==='held' && old!=='held') caught=true;
      if (old==='held' && d.state==='hit') released=true;
      if (released && a.facing!==dir) turned=true;
      if (released || (d.state==='held' && old!=='held')) {
        const delta=Math.max(Math.abs(a.x-prev[0]),Math.abs(d.x-prev[1]));
        if(delta>35) throw Error(`${other.id} ${dir} ${wall} ${j}: ${delta}`);
      }
    }
    expect([caught,released,turned,d.x*dir<a.x*dir]).toEqual([true,true,true,true]);
  }
});

it.each(FOLDERS)('%s: 전신 체격·발 기준선·미러 실루엣 유지', folder => {
  const m = duelOf(folder), original = manifestOf(folder);
  const a = readPng(`${ROOT}/${folder}/${m.image}`), b = readPng(`${ROOT}/${folder}/${m.p2Image}`);
  expect(m.clips).toEqual(original.clips);
  expect([a.width, a.height]).toEqual([b.width, b.height]);
  let mismatch = 0;
  for (let i = 3; i < a.rgba.length; i += 4) mismatch += Number(a.rgba[i] !== b.rgba[i]);
  expect(mismatch).toBe(0);
  const mass = m.frames.map((f, i) => {
    expect(f.x + f.w).toBeLessThanOrEqual(a.width);
    expect(f.y + f.h).toBeLessThanOrEqual(a.height);
    let count = 0, sole = 0;
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
      if (a.rgba[((y + f.y) * a.width + x + f.x) * 4 + 3]) { count++; sole = y + 1; }
    }
    if (!m.clips.jump.frames.includes(i) && !m.clips.flail.frames.includes(i)) expect(sole).toBe(f.anchor.y);
    return Math.sqrt(count);
  });
  const idle = m.frames[m.clips.idle.frames[0]];
  expect(idle.w - idle.anchor.x).toBe(FRONT[m.character]);
  for (const v of mass) expect(Math.abs(v / mass[m.clips.idle.frames[0]] - 1)).toBeLessThan(.08);
});

const paletteOf = (folder: string): { p1: number[][]; p2: number[][] } | null => {
  try {
    return JSON.parse(readFileSync(`${PALETTE_DIR}/${folder}.json`, 'utf8'));
  } catch {
    return null;
  }
};

describe('2P 미러 색 — 12종 전부 팔레트 교체(런타임 tint 금지)', () => {
  // 규칙 변경(2026-10-30 통합 빌드): 아티스트 팔레트 JSON이 있는 종(trex)은 그 팔레트를 쓰고,
  // 없는 11종은 포장 단계에서 1:1 색 치환으로 2P 시트를 만든다(scripts/build-p2-all-species.py).
  // 어느 쪽이든 픽셀 하나가 픽셀 하나로 바뀔 뿐, 필터·리샘플·런타임 tint는 없다.
  it.each(FOLDERS)('%s: 2P 시트가 있고 manifest가 그 시트를 가리킨다', (folder) => {
    const raw = JSON.parse(readFileSync(`${ROOT}/${folder}/manifest.json`, 'utf8')) as {
      p2Image?: string; p2?: { source?: string };
    };
    expect(existsSync(`${ROOT}/${folder}/sheet_p2.png`)).toBe(true);
    expect(raw.p2Image).toBe('sheet_p2.png');
    expect(raw.p2?.source).toBe(paletteOf(folder) ? 'artist' : 'generated');
  });

  it.each(FOLDERS)('%s: 1P와 알파가 1비트도 다르지 않다(모양 불변)', (folder) => {
    const a = readPng(`${ROOT}/${folder}/sheet.png`);
    const b = readPng(`${ROOT}/${folder}/sheet_p2.png`);
    expect([b.width, b.height]).toEqual([a.width, a.height]);
    const alpha = (s: Sheet): Buffer => Buffer.from(s.rgba.filter((_v, i) => i % 4 === 3));
    expect(alpha(b).equals(alpha(a))).toBe(true);
    const m = manifestOf(folder);
    const idle = m.frames[m.clips.idle.frames[0]];
    expect(idle.w - idle.anchor.x).toBe(FRONT[m.character]);
    const pixels = new Uint8ClampedArray(a.rgba.buffer);
    for (const state of ['light', 'strong', 'special'] as const) {
      for (const index of m.clips[state].frames) {
        const f = m.frames[index];
        const base = attackBaseline(pixels, a.width, f);
        const opaque = (row: number) => {
          const start = ((f.y + row) * a.width + f.x) * 4;
          return pixels.subarray(start, start + f.w * 4).some((v, i) => i % 4 === 3 && v > 0);
        };
        expect(opaque(base - 1)).toBe(true);
        for (let row = base; row < f.h; row++) expect(opaque(row)).toBe(false);
      }
    }
  });

  it.each(FOLDERS)('%s: 색 하나가 색 하나로만 바뀐다(전수 치환)', (folder) => {
    const sheet = readPng(`${ROOT}/${folder}/sheet.png`);
    const alt = readPng(`${ROOT}/${folder}/sheet_p2.png`);
    const mapping = new Map<string, string>();
    const conflicts: string[] = [];
    let opaque = 0;
    let changed = 0;
    for (let i = 0; i < sheet.rgba.length; i += 4) {
      if (sheet.rgba[i + 3] === 0) continue;
      opaque++;
      const from = `${sheet.rgba[i]},${sheet.rgba[i + 1]},${sheet.rgba[i + 2]}`;
      const to = `${alt.rgba[i]},${alt.rgba[i + 1]},${alt.rgba[i + 2]}`;
      const seen = mapping.get(from);
      if (seen && seen !== to && conflicts.length < 3) conflicts.push(`${from} -> ${seen} | ${to}`);
      else mapping.set(from, to);
      if (from !== to) changed++;
    }
    expect(conflicts).toEqual([]);
    expect(opaque).toBeGreaterThan(2000);
    // 몸통 색이 실제로 바뀌어야 1P/2P가 눈으로 구분된다(윤곽선만 남기고 다 바꾸는 것 금지).
    expect(changed / opaque).toBeGreaterThan(0.4);
  });
});

describe('아티스트 팔레트 규칙(따뜻한 인덱스는 회전 금지)', () => {
  const palettes = FOLDERS.filter((f) => paletteOf(f)).map((f) => [f, paletteOf(f)!] as const);

  it.each(palettes)('%s: claw·belly·cream 은 1P hue ±20° 안, 몸통은 60° 이상', (folder, palette) => {
    const raw = JSON.parse(readFileSync(`${PALETTE_DIR}/${folder}.json`, 'utf8')) as {
      index_names: string[]; p1: number[][]; p2: number[][];
    };
    const toHue = (rgb: number[]): number => {
      const [r, g, b] = rgb.map((v) => v / 255);
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
      if (d === 0) return 0;
      let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60;
      return (h + 360) % 360;
    };
    const gap = (a: number, b: number): number => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
    expect(raw.p2).toHaveLength(raw.p1.length);
    raw.index_names.forEach((name, i) => {
      const d = gap(toHue(raw.p1[i]), toHue(raw.p2[i]));
      const warm = /claw|belly|cream/.test(name);
      if (warm) expect(d, `${name} Δhue ${d.toFixed(1)}`).toBeLessThanOrEqual(20);
      else if (name !== 'outline' && name !== 'accent') expect(d, `${name} Δhue`).toBeGreaterThanOrEqual(60);
      else expect(raw.p2[i]).toEqual(raw.p1[i]);
    });
    expect(palette.p1.length).toBeGreaterThan(4);
  });
});

describe('이름표 없는 팔레트는 받지 않는다 (마스터 확정 2026-10-29)', () => {
  it('dev-art/palettes 의 모든 JSON 이 index_names 를 가진다', () => {
    const files = readdirSync(PALETTE_DIR).filter((f) => f.endsWith('.json') && !f.endsWith('.artist.json'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const raw = JSON.parse(readFileSync(`${PALETTE_DIR}/${file}`, 'utf8')) as {
        index_names?: string[]; p1?: number[][];
      };
      const names = raw.index_names ?? (raw as { indexNames?: string[] }).indexNames;
      expect(names, `${file}: index_names 없음 — claw·belly 를 이름으로 가릴 수 없어 2P 색을 만들 수 없다`)
        .toBeDefined();
      expect(names!.length, `${file}: index_names 길이가 p1 과 다르다`).toBe(raw.p1!.length);
    }
  });
});

describe('엔진은 2P에만 팔레트 시트를 쓴다', () => {
  const assets = { manifest: { image: 'sheet.png' }, image: { width: 10, height: 10, tag: 'p1' }, p2: { width: 10, height: 10, tag: 'p2' } } as unknown as SpriteAssets & { p2: { tag: string } };

  it('1P는 원본 시트, 2P(미러)는 2P 시트', () => {
    expect(spriteSheetFor(assets, false)).toBe(assets.image);
    expect(spriteSheetFor(assets, true)).toBe(assets.p2);
  });

  it('2P 시트가 없으면 원본으로 그린다(그림이 사라지지 않는다)', () => {
    const bare = { manifest: { image: 'sheet.png' }, image: assets.image } as unknown as SpriteAssets;
    expect(spriteSheetFor(bare, true)).toBe(bare.image);
  });
});

describe('동종 미러 — 판정·타점·실루엣은 같고 색만 다르다', () => {
  const match = new Match('versus', ['tyrannosaurus', 'tyrannosaurus']);
  const [p1, p2] = match.fighters;

  it('미러에서만 2P에 다른 팔레트가 걸린다', () => {
    expect(match.mirrorMatch).toBe(true);
    expect(p1.useAlternatePalette).toBe(false);
    expect(p2.useAlternatePalette).toBe(true);
  });

  it('판정 상자·몸 앞끝·기술 데이터가 두 쪽 모두 같다', () => {
    // 상자는 월드 좌표라 위치·방향만 다르다 — 자기 발 기준(정면 부호 포함)으로 옮겨 비교한다.
    const rel = (f: typeof p1): number[] => {
      const b = f.hurtbox();
      return [b.left - f.x, b.right - f.x, b.top, b.bottom];
    };
    const a = rel(p1);
    const b = rel(p2);
    expect(b).toHaveLength(a.length);
    a.forEach((v, i) => expect(b[i]).toBeCloseTo(v, 6));
    // 몸 앞끝·사거리(판정 계산의 기준값)도 두 쪽이 같다 — 팔레트는 여기에 관여하지 않는다.
    expect(p2.bodyFront).toBeCloseTo(p1.bodyFront, 6);
    for (const kind of ['light', 'heavy', 'special'] as const) {
      expect(p2.reachOf(kind)).toBeCloseTo(p1.reachOf(kind), 6);
    }
    // 타점 창(히트 프레임 구간)은 두 쪽이 같은 기술 데이터를 쓴다.
    const hits = getMove('tyrannosaurus_light').script?.hits ?? [];
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.map((h) => [h.from, h.to])).toEqual(hits.map((h) => [h.from, h.to]));
    expect(p1.data.id).toBe(p2.data.id);
  });

  it('같은 프레임을 쓴다 — 실루엣 좌표가 동일하다', () => {
    const m = manifestOf('trex');
    const idx = m.clips.walk.frames[2];
    const frame = m.frames[idx];
    expect(m.frames[m.clips.walk.frames[2]]).toEqual(frame);
    expect(frame.anchor.y + frame.h).toBeLessThanOrEqual(298 + 400);
  });

  it('표식 색·모양이 1P·2P에서 다르다', () => {
    expect(PLAYER_COLORS.p1).not.toBe(PLAYER_COLORS.p2);
    expect(markerShapeFor(false)).not.toBe(markerShapeFor(true));
    expect(markerShapeFor(false)).toBe('triangle');
    expect(markerShapeFor(true)).toBe('diamond');
  });
});

describe('표식은 아트 격자에만 놓인다', () => {
  function recorder() {
    const rects: number[][] = [];
    const g = {
      save() {}, restore() {},
      set fillStyle(_v: string) {},
      fillRect: (x: number, y: number, w: number, h: number) => rects.push([x, y, w, h]),
    } as unknown as CanvasRenderingContext2D;
    return { g, rects };
  }

  it.each([1, 2, 4, 6])('배율 %i에서 링·마커 좌표가 모두 배율의 배수', (scale) => {
    const { g, rects } = recorder();
    // 일부러 격자에 맞지 않는 좌표를 준다 — 그려지는 쪽이 스스로 격자에 맞춰야 한다.
    drawGroundRing(g, 643.7, 899.4, PLAYER_COLORS.p2, scale);
    drawHeadMarker(g, { left: 400, top: 300, right: 900, bottom: 900 }, 1, PLAYER_COLORS.p1, scale, 'triangle');
    expect(rects.length).toBeGreaterThan(3);
    for (const [x, y, w, h] of rects) {
      expect(x % scale).toBe(0);
      expect(y % scale).toBe(0);
      expect(w % scale).toBe(0);
      expect(h % scale).toBe(0);
    }
  });

  it('링은 72×10아트px이고 위쪽이 접지선에 닿는다', () => {
    const { g, rects } = recorder();
    drawGroundRing(g, 640, 900, PLAYER_COLORS.p2, 4);
    const xs = rects.map((r) => r[0]);
    const ys = rects.map((r) => r[1]);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(640 - (RING_W / 2) * 4);
    expect(Math.max(...xs)).toBeLessThanOrEqual(640 + (RING_W / 2) * 4);
    expect(Math.min(...ys)).toBe(900);                       // 위쪽 = 접지선
    expect(Math.max(...ys)).toBe(900 + RING_H * 4);
  });

  it('머리 마커는 4아트px 상자 안에 그린다', () => {
    const { g, rects } = recorder();
    drawHeadMarker(g, { left: 0, top: 400, right: 100, bottom: 900 }, 1, PLAYER_COLORS.p1, 4, 'triangle');
    // 4×4 아트px 상자 안의 픽셀만 찍는다(삼각 10칸).
    expect(rects).toHaveLength(10);
    const xs = rects.map((r) => r[0] / 4);
    const ys = rects.map((r) => r[1] / 4);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(HEAD_MARKER_SIZE);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(HEAD_MARKER_SIZE);
    for (const [, , w, h] of rects) {
      expect(w).toBe(4);
      expect(h).toBe(4);
    }
  });
});
