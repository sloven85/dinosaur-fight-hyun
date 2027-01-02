import type {Fighter} from '../../combat/Fighter';
import {airArt} from '../../combat/air';
import {comboArt} from '../../combat/combos';
import {holdIn} from '../../combat/duel';
import {contactWindows} from '../../combat/contactBeat';
import {sampleChannel,sampleFace} from '../../combat/moveScript';
import type {MoveData} from '../../combat/types';
import {PIXEL_ART_SCALE as S} from './PixelBackground';
import {isCrouched,type SpriteAssets,type SpriteFrame} from './SpeciesSprite';
import {uniqueTips} from './UniqueTips';

export interface Pose {assets:SpriteAssets;frame:SpriteFrame;x:number;y:number;dir?:1|-1;lean?:number;sole?:number;u?:number;v?:number}
const clamp=(x:number,l:number,h:number)=>Math.max(l,Math.min(h,x));
const unit=(x:number)=>clamp(x,0,1);
/** 원래 그림에서 잰 끝점을, 크기를 맞춘 그림 위의 자리로 옮긴다. */
export function onArt([x,y]:readonly number[],f:SpriteFrame,assets?:SpriteAssets){
  if(!f.size)return [x,y];
  const u=Math.round(x*f.size),v=Math.round(y*f.size),data=assets?.pixels;
  if(!data)return [u,v];
  // 반올림으로 그림 밖에 떨어졌으면 가장 가까운 칠해진 자리를 쓴다.
  let best=[u,v],far=Infinity;
  for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){
    const cx=f.anchor.x+u+dx,cy=f.anchor.y+v+dy,d=dx*dx+dy*dy;
    if(d<far&&cx>=0&&cy>=0&&cx<f.w&&cy<f.h&&data[4*((f.y+cy)*assets.image.width+f.x+cx)+3]){far=d;best=[u+dx,v+dy];}
  }
  return best;
}
const grid=(x:number)=>Math.round(x/S)*S;
const base:Record<string,number[][]>={
  ankylosaurus:[[70,-47],[90,-12],[76,-35]],brachiosaurus:[[121,-100],[90,-12],[134,-101]],
  carnotaurus:[[70,-64],[64,-55],[65,-43]],dilophosaurus:[[53,-47],[43,-44],[50,-45]],
  pachycephalosaurus:[[62,-53],[52,-37],[59,-36]],pteranodon:[[58,-47],[53,-3],[58,-34]],
  spinosaurus:[[86,-80],[67,-36],[93,-61]],stegosaurus:[[82,-48],[82,-48],[92,-30]],
  therizinosaurus:[[74,-45],[52,-38],[75,-54]],tyrannosaurus:[[79,-78],[69,-34],[80,-60]],
  parasaurolophus:[[112,-80],[86,-46],[104,-76]],
  triceratops:[[65,-50],[69,-32],[70,-67]],velociraptor:[[46,-21],[39,-44],[52,-40]],
};
export const contactArt=Object.fromEntries(Object.entries(base).map(([id,row])=>[id,row.map((tip,i)=>
  id==='triceratops' && i===1 ? [74,-87] : id==='ankylosaurus' && i===2 ? tip : uniqueTips[id+'_'+['light','heavy','special'][i]]?.[0]??tip)]));

export function outline(data:Uint8ClampedArray,stride:number,f:SpriteFrame) {
  return Array.from({length:f.h},(_,i)=>{
    let run=0;
    for(let x=f.w-1;x>=0;x--){
      run=data[((f.y+i)*stride+f.x+x)*4+3]?run+1:0;
      if(run===4)return x+run-f.anchor.x;
    }
    return -Infinity;
  });
}
export function socket(p:Pose,desired:number,dir:number,radius:number){
  let best=-Infinity,x=p.frame.w-p.frame.anchor.x,y=desired;
  p.assets.outlines?.get(p.frame)?.forEach((edge,i)=>{
    const height=p.frame.anchor.y-i,d=Math.abs(height-desired),score=edge-d*.35-Math.max(0,d-radius)*5;
    if(score>best){best=score;x=edge;y=height;}
  });
  return {x:p.x+dir*x*S,y:p.y-y*S};
}
export function beat(m:MoveData,t:number){
  const s=m.script!,windows=contactWindows(m),shots=s.events?.filter(e=>e.type==='projectile')??[];
  const first=shots[0]?.f??m.startupFrames;
  const beats=windows.length?windows:[{from:first,to:shots.at(-1)?.f??first+2}];
  const idx=beats.findIndex(h=>t<=h.to),i=idx<0?beats.length-1:idx,h=beats[i];
  const start=i?beats[i-1].to:0,wind=unit((t-start)/Math.max(1,h.from-start));
  const back=unit((t-h.to)/Math.max(1,s.frames-h.to)),follow=unit((t-h.from)/Math.max(1,h.to-h.from));
  const step=wind<1?(wind<.28&&!i?0:wind<.55&&!i?1:wind<.76?2:3):back>.65?7:back>0?6:follow>.45?5:4;
  return {h,i,step,wind,back,follow,start};
}
/**
 * 때린 뒤를 네 토막으로 나눈다: 뻗은 채 버티기 → 거두기 → 자세 잡기 → 숨 고르기.
 * 한 그림으로 멈춰 서지 않게 하고, 몸이 밀려 나간 거리도 천천히 되돌린다.
 */
export function windDown(m:MoveData,t:number){
  const {h}=beat(m,t),left=m.script!.frames-h.to,since=t-h.to;
  if(since<=0)return {step:5,weight:1,sway:0};
  const hold=Math.min(9,Math.round(left*.28)),rest=unit((since-hold)/Math.max(1,left-hold));
  return {step:since<=hold?5:rest<.42?6:rest<.78?7:8,weight:1-rest*rest*(3-2*rest),
    // 거두는 순간 뒤로 살짝 젖혔다가 가라앉는다.
    sway:since<=hold||left<18?0:-.0625*Math.sin(Math.PI*unit(rest/.6))};
}
/** 특수기에서 때리는 순간마다 바꿔 쓰는 그림과 끝점. */
const passes:Record<string,readonly (readonly [number,readonly [number,number]])[]>={
  velociraptor_special:[[34,[52,-40]],[56,[39,-44]],[34,[52,-40]],[18,[46,-21]],[34,[52,-40]]],
};
/** 한 그림으로 버티던 구간을 채우는 되풀이 그림. [시작, 끝, 한 장당 틱, 그림들]. */
const cycles:Record<string,readonly (readonly [number,number,number,readonly number[]])[]>={
  triceratops_special:[[42,74,4,[36,31,32,33,34]]],
  stegosaurus_special:[[13,66,5,[34,35,36,31]]],
  pteranodon_special:[[35,120,5,[32,28,43,28]]],
};
/**
 * 안킬로 철벽 반격의 버티기와 땅 치기. 원래 그림(30~37번)은 도트가 굵어 다른 공룡처럼 보여서
 * 약·강공격과 뜀뛰기 그림으로 다시 짰다. 반격에 성공한 그림(68~75번)은 여기서 쓰지 않는다.
 */
function brace(t:number){
  if(t<5)return 22;
  if(t<68)return [23,23,23,16][Math.floor((t-5)/8)%4];
  if(t<73)return 15;
  if(t<80)return 11;
  return t<89?16:t<93?23:22;
}
function cycled(id:string,t:number){
  const c=cycles[id]?.find(([from,to])=>t>=from&&t<to);
  return c&&c[3][Math.floor((t-c[0])/c[2])%c[3].length];
}
export function jawBeat(m:MoveData,t:number,held:boolean,blocked:boolean,stop:number){
  const s=m.script!,g=s.grab;
  if(g&&t>=g.miss)return {pose:t<g.miss+5?4:6,reach:unit(1-(t-g.miss)/11)};
  if(held)return {pose:t===g?.success||stop>0||s.hits?.some(h=>h.target==='held'&&t===h.from)?2:3,reach:1};
  const release=s.events?.find(e=>e.type==='throw')?.f;
  if(release&&t>=release)return {pose:t<release+6?1:6,reach:unit(1-(t-release)/12)};
  const {h,i,wind,back}=beat(m,t);
  if(t<h.from)return {pose:wind<.25&&!i?0:wind<.4?3:1,reach:(i?.6:0)+(i?.4:1)*unit((wind-.4)/.45)};
  if(blocked)return {pose:3,reach:stop>=2?1:.55};
  if(back>0)return {pose:back<.3?3:6,reach:unit(1-back*1.6)};
  return {pose:i?4:2,reach:1};
}

const commands:Record<string,number[]>={smash:[52,53,54,55,56,57,58,59],rush:[2,4,62,63,64,65,66,67],
  grab:[60,61,62,63,64,65,66,67],rise:[60,62,56,57,56,64,58,67]};
/** 머리가 둘로 보이거나 꼬리가 손처럼 보이는 그림은 같은 공룡의 다른 자세로 대신한다. */
const swaps:Record<string,Record<number,number>>={pachycephalosaurus:{54:31,55:24},stegosaurus:{55:17,63:17},
  ankylosaurus:{60:14,61:15,62:16,63:17,64:18,65:18,66:20,67:21}};
/** 잡을 때 꼬리로 찌르지 않고 머리를 내밀게 한다. */
const grabSwaps:Record<string,Record<number,number>>={stegosaurus:{64:63,65:63},ankylosaurus:{60:14,61:15,62:16,63:17,64:18,65:18,66:20,67:21}};
/** 트리케라톱스 52~67번은 몸이 얼룩지고 어두운 그림이라, 네 기술 모두 밝은 그림으로 짠다. [그림 8장, 때리는 끝점]. */
export const ownCommands:Record<string,Record<string,readonly [readonly number[],readonly [number,number]]>>={triceratops:{
  smash:[[22,26,27,28,25,25,24,22],[74,-48]],rush:[[2,4,32,33,34,35,36,37],[66,-64]],
  grab:[[22,23,24,25,25,25,24,22],[74,-48]],rise:[[22,24,25,25,26,27,29,22],[74,-87]],
},parasaurolophus:{
  smash:[[30,54,54,57,55,60,65,29],[72,-10]],rush:[[3,5,16,17,18,56,20,21],[112,-80]],
  grab:[[20,63,58,52,52,52,63,21],[92,-28]],rise:[[63,52,58,52,53,53,61,21],[76,-106]],
}};
/** 서 있는 자세와 비슷해서 때리는 티가 안 나던 약공격을, 몸을 크게 쓰는 그림으로 짠다. [그림 8장, 때리는 끝점]. */
export const bigLights:Record<string,readonly [readonly number[],readonly [number,number]]>={
  // 뒷발로 박차고 뿔을 내민다.
  triceratops_light:[[22,31,32,33,34,34,31,22],[66,-64]],
  // 웅크렸다가 앞발을 들고 뛰어들어 어깨로 민다.
  ankylosaurus_light:[[14,23,23,16,11,11,16,20],[78,-52]],
};
const jawHeights=[43,51,60,68,76,85,93,102];
const paths=new WeakMap<NonNullable<Fighter['attack']>,{x:number;y:number;frame:number;row:number;lean:number;px:number;py:number;dive?:number;gone?:number}>();
/** 마지막으로 그린 공격 자세. 연속기의 다음 단은 여기에서 이어진다. */
const drawn=new WeakMap<Fighter,{atk:object;assets:SpriteAssets;frame:SpriteFrame;px:number;py:number;lean:number}>();
const supports=new WeakMap<SpriteFrame,Map<number,number>>();
export function support(p:Pose,angle:number){
  if(!angle)return 0;
  const f=p.frame,rows=p.assets.outlines?.get(f);
  let cache=supports.get(f);
  if(!cache){cache=new Map();supports.set(f,cache);}
  const known=cache.get(angle);if(known!==undefined)return known;
  let bottom=-Infinity;
  rows?.forEach((x,i)=>{bottom=Math.max(bottom,x*Math.sin(angle)+(i+1-f.anchor.y)*Math.cos(angle));});
  const y=Number.isFinite(bottom)?Math.ceil(bottom):0;cache.set(angle,y);return y;
}
export function ceiling(p:Pose){p.y=Math.max(p.y,(p.frame.anchor.y-202)*S);}

// Track the leading surface of the opponent throughout wind-up. Narrow isolated
// pixels (e.g. feather tips) are not stable aiming landmarks.
function surface(target:Pose,y:number,approach:number,left:number,right:number){
  const {frame:f,assets}=target, pixels=assets.pixels;
  const row=Math.floor((y-grid(target.y))/S+f.anchor.y);
  if(!pixels||row<0||row>=f.h)return;
  const dir=target.dir??1,step=dir*approach;
  let run=0;
  for(let i=0;i<f.w;i++){
    const u=step===1?i:f.w-1-i;
    const x=grid(target.x)+dir*S*(u+.5-f.anchor.x);
    if(x>=left&&x<=right&&pixels[4*((f.y+row)*assets.image.width+f.x+u)+3]){
      if(++run===4)return x;
    }else run=0;
  }
  return undefined;
}

// Predict the incoming root from the move keys, not the result of a hit.
// The anticipation and recovery share the same bounded translation channel.
export function strike(a:Fighter,d:Fighter,p:Pose,target:Pose){
  const atk=a.attack!,{move:m,frame:t,script:r}=atk,s=m.script!,id=m.id;
  const {step,wind,h,back,i:blow,start}=beat(m,t),g=s.grab,kind=m.kind==='light'?0:m.kind==='heavy'?1:2;
  const air=airArt(id),art=comboArt(id,blow)??air;
  const own=ownCommands[a.data.id]?.[id]??bigLights[id];
  const cmd=art?.poses??own?.[0]??commands[id]?.map(f=>(id==='grab'?grabSwaps:swaps)[a.data.id]?.[f]??f),counter=id==='ankylosaurus_special'&&r?.countered;
  const {frames,clips}=p.assets.manifest;
  const before=art&&(atk.combo?.length??0)>1&&!paths.has(atk)?drawn.get(a):undefined;
  const path=paths.get(atk)??(before&&Math.abs(before.px-a.x)<400
    ?{x:before.px-a.x,y:0,frame:-1,row:3,lean:before.lean,px:before.px,py:before.py}
    :{x:0,y:0,frame:-1,row:3,lean:0,px:a.x,py:a.y});
  const last=windDown(m,t),chained=!!art&&(atk.combo?.length??0)>1;
  let k=step;
  if(back>0&&(m.kind!=='special'||id==='dilophosaurus_special'||id==='brachiosaurus_special'))k=last.step;
  // 이어 치는 공격은 평소 자세로 돌아가지 않고 때린 자세에서 바로 다음 준비로 넘어간다.
  if(chained&&wind<1)k=wind<.45?1:wind<.75?2:3;
  // 앞발을 들고 일어서는 그림은 잡기가 쓴다. 강공격은 네 발로 딛고 받는다.
  if(id==='triceratops_heavy')k=k===5?4:k===6?7:k===7?0:k;
  if(id==='therizinosaurus_heavy'&&t>=11&&t<=24)k=t<21?4:5;
  if(id==='tyrannosaurus_special'&&t>=22&&t<33)k=t<27?4:5;
  if(id==='ankylosaurus_special')k=counter?(t<109?Math.floor((t-100)*4/9):step):t>84?(t<91?6:7):step;
  if(id==='pteranodon_special'){
    if(a.holding)k=t<48?4:5;
    else if(g&&t>=g.to+1) k=t<(r?.grabbed?86:g.miss+6)?6:7;
  }
  const active=t>=h.from&&t<=h.to;
  if((cmd||id==='therizinosaurus_special') && active)k=4;
  const pair=uniqueTips[id];
  if(!cmd&&!pair&&active)k=4;
  const settled=k===8;
  if(settled)k=7;
  const pass=passes[id]?.[blow];
  p.frame=frames[cmd?cmd[k]:counter?68+k:clips[kind===0?'light':kind===1?'strong':'special'].frames[k]];
  if(art?.windup&&t<h.from)p.frame=frames[art.windup[Math.min(art.windup.length-1,Math.floor((t-start)*art.windup.length/(h.from-start)))]];
  if(pass&&active)p.frame=frames[pass[0]];
  if(id==='ankylosaurus_special'&&!counter)p.frame=frames[brace(t)];
  // 머리 위에서 튀어 오르는 동안은 똑바로 섰다가, 내려찍기 직전에 다시 거꾸로 뒤집는다.
  const hop=id==='pachycephalosaurus_special'&&t>11&&t<h.from-5;
  if(hop)p.frame=frames[clips.jump.frames[0]];
  const loop=cycled(id,t);
  if(loop!==undefined&&!counter&&(id!=='pteranodon_special'||a.holding||r?.grabbed))p.frame=frames[loop];
  // 테리지노와 딜로포의 약공격 그림은 목이 짧게 그려져 있다. 준비와 복귀는 서 있을 때와 같은 그림으로 잇는다.
  if((id==='therizinosaurus_light'||id==='dilophosaurus_light')&&!cmd&&(k<2||k>5))p.frame=frames[clips.strong.frames[k%6?1:0]];
  if(settled)p.frame=frames[clips.idle.frames[0]];
  if(chained&&t<h.from){
    const held=drawn.get(a);
    if(t<=1&&held&&held.atk!==atk){p.assets=held.assets;p.frame=held.frame;}
    // 뛰어올라 때린 뒤에는 땅에 닿을 때까지 떨어지는 자세를 쓴다.
    else if(a.y<-24&&!art?.windup)p.frame=frames[clips.jump.frames[1]];
  }
  const jaw=a.data.id==='tyrannosaurus'&&kind!==2&&!cmd&&!art&&p.assets.bite;
  const hurt=d.hurtbox();
  // 앉은 상대는 앉은 그림의 키에 맞춰 겨눈다. 서 있는 키로 겨누면 머리 위로 지나간다.
  const near=isCrouched(d)?target.frame:target.assets.manifest.frames[target.assets.manifest.clips.idle.frames[0]];
  const low=d.recovering&&d.attack?.move.id==='grab';
  const desired=clamp(Math.min((a.y-hurt.top)/S-7,near.anchor.y-14,low?48:75),42,101);
  if(jaw){
    const pose=jawBeat(m,t,!!a.holding,false,a.hitstopFrames).pose;
    if(t<h.from)path.row=clamp(Math.round((101-desired)/8.4),0,7);
    p.assets={manifest:p.assets.manifest,image:jaw,pixels:p.assets.jawPixels};
    p.frame={x:pose*208,y:(path.row+(a.look === true ? 8 : 0))*160,w:208,h:160,anchor:{x:104,y:144},source:'bite.png'};
  }
  const jawPose=p.frame.x/208;
  const lead=id==='therizinosaurus_heavy'&&t>14;
  const contactFrame=frames[pass?pass[0]:cmd?cmd[4]:counter?72:clips[kind===0?'light':kind===1?'strong':'special'].frames[lead?5:4]];
  const sized=([x,y]:readonly number[])=>jaw?[x,y]:onArt([x,y],contactFrame,p.assets);
  const tip=sized(pass?pass[1]:jaw?[jawPose===4?87:89,(jawPose===3?[40,48,56,65,73,82,90,99]:jawHeights)[path.row]-144]:art?art.tip:own?own[1]:cmd?base[a.data.id][id==='smash'||id==='rise'?1:0]:
    id==='dilophosaurus_heavy'?[48,-72]:pair?.[k===5?1:0]??contactArt[a.data.id][kind]);
  const area=id==='brachiosaurus_special'||id==='parasaurolophus_special'||(id==='ankylosaurus_special'&&!counter)||id.startsWith('stegosaurus_')&&kind!==0&&!art||!!air?.still;
  const when=Math.max(t,h.from),dir=r&&!r.decoys.length?r.startFacing*sampleFace(s,when):a.facing;
  const channel=(f:number)=>r?sampleChannel(s,'x',f)+sampleChannel(s,'xr',f)*r.dashDistance+sampleChannel(s,'xw',f)*r.wallDistance+sampleChannel(s,'xo',f)*r.opponentGap:0;
  const root=a.x+(r?.startFacing??dir)*(channel(when)-channel(t));
  const naturalY=Math.min(0,a.y+sampleChannel(s,'y',when)-sampleChannel(s,'y',t));
  const spin=id==='therizinosaurus_special';
  const travel=id==='velociraptor_special'||id==='carnotaurus_special';
  const forward=travel?(root<d.x?1:-1):dir;
  p.dir=travel?(a.x<d.x?1:-1):a.facing;
  if(spin)p.dir=r?.startFacing??a.facing;
  const weight=area||hop?0:jaw&&a.holding?1:(t<h.from?(spin?unit(t/14):wind):m.kind==='special'?1-unit(back*2):last.weight);
  const nextTip=lead?sized(uniqueTips.therizinosaurus_heavy[1]):tip;
  const maxHeight=Math.min((d.y-hurt.top)/S-5,near.anchor.y-11,lead?target.frame.anchor.y*.65:Infinity,low?46:Infinity,counter?68:Infinity);
  let tilt=0;
  if(!area&&!jaw&&nextTip[0]>=20) {
    // Pick a full-body pitch for the incoming key pose by pivoting about
    // its supporting foot. Never lower feet through the floor.
    while(tilt<.72 && support({...p,frame:contactFrame},tilt)-nextTip[0]*Math.sin(tilt)-nextTip[1]*Math.cos(tilt)>maxHeight)tilt+=1/32;
  }
  const goal=tilt*(lead?unit((t-14)/7):weight)+(area||jaw||m.kind==='special'||a.y<0?0:last.sway);
  if(t!==path.frame)path.lean+=clamp(goal-path.lean,-.15,.15);
  const lean=p.lean=Math.round(path.lean*32)/32,sole=p.sole=support(p,lean);
  const u=tip[0]+.5,v=tip[1]+.5;
  const tx=u*Math.cos(lean)-v*Math.sin(lean),ty=u*Math.sin(lean)+v*Math.cos(lean)-sole;
  const height=clamp((-naturalY+d.y)/S-ty,3,maxHeight);
  const approach=spin?p.dir:forward;
  const row=target.frame.anchor.y-Math.round(height);
  const rim=target.assets.outlines?.get(target.frame)?.[row];
  const edge=Number.isFinite(rim)?target.x-approach*rim!*S:socket(target,height,-approach,4).x;
  const vertical=id==='pteranodon_special'||id==='pachycephalosaurus_special';
  const box='box' in h?h.box:undefined;
  const limit=box?(box.anchor==='center'?0:a.bodyFront)+box.x+box.w:a.bodyFront+110;
  // The leading chest band in flail_00 is different on the tall upright sheets.
  const chest=d.data.id==='tyrannosaurus'?32:d.data.id==='therizinosaurus'?36:40;
  const dy=jaw&&a.holding?Math.min(0,target.y-chest*S-S*ty):vertical||naturalY<0?d.y-height*S-naturalY-S*ty:0;
  const lineY=grid(Math.max((contactFrame.anchor.y-202)*S,Math.min(0,naturalY+grid(clamp(dy,-100,320)))))+S*ty;
  const front=surface(target,lineY,approach,hurt.left+4,hurt.right-4);
  const distance=clamp((edge-root)*approach+24,0,limit);
  const aim=front??clamp(root+approach*distance,hurt.left+24,hurt.right-24);
  // 안쪽에 붙잡은 만큼은 물러서지 않는다.
  const thrust=aim-root-approach*S*tx+(a.holding&&id==='grab'?approach*holdIn(d.data.id):0);
  if(t!==path.frame){
    // 순간이동한 만큼은 미끄러지지 않고 바로 옮겨 그린다.
    const gone=r?.decoys.length??0;
    if(gone!==(path.gone??0)){path.gone=gone;path.px=a.x+grid(path.x=0);}
    const span=id==='spinosaurus_special'?680:390;
    const xGoal=weight*clamp(thrust,-span,span);
    const yGoal=weight*clamp(dy,-100,vertical?400:320);
    const dart=id==='velociraptor_light'||id==='pteranodon_light';
    // 준비가 짧은 두 공룡은 더 빨리 뛰어들어야 팔다리가 상대에게 닿는다.
    const rate=dart?92:spin?56:kind===0||cmd?60:44;
    path.x+=clamp(xGoal-path.x,-rate,rate);path.y+=clamp(yGoal-path.y,-32,vertical?52:32);
    const speed=id==='velociraptor_special'?120:id==='carnotaurus_special'||id==='carnotaurus_heavy'?112:dart?92:64;
    if(id==='spinosaurus_special'&&t<h.from){
      // 잠긴 채로는 들어간 자리에서 솟구칠 자리까지 곧장 헤엄친다.
      const swim=unit((t-18)/(h.from-1-18)),from=t<=18?a.x:path.dive??a.x;
      path.dive=from;
      path.x=from+(root+clamp(thrust,-span,span)-from)*swim*swim*(3-2*swim)-a.x;
    }
    let px=a.x+grid(path.x);
    if(travel && t>=h.from-5) {
      const sign=px<d.x?1:-1;
      const outer=clamp(px+sign*tx*S,hurt.left+24,hurt.right-24)-sign*tx*S;
      px+=clamp(outer-px,-300,300)*weight;
    }
    path.px+=clamp(px-path.px,-speed,speed);
    path.py+=clamp(Math.min(0,p.y+grid(path.y))-path.py,-56,vertical?80:56);
    path.frame=t;paths.set(atk,path);
  }
  p.x=path.px;p.y=path.py;ceiling(p);
  if(t>=h.from)drawn.set(a,{atk,assets:p.assets,frame:p.frame,px:p.x,py:p.y,lean});
  if(travel && active)p.dir=p.x<d.x?1:-1;
  if(area||(!active&&!a.holding))return;
  p.u=tip[0]+p.frame.anchor.x;p.v=tip[1]+p.frame.anchor.y;
  return {x:grid(p.x)+p.dir*S*tx,y:grid(p.y)+S*ty};
}
