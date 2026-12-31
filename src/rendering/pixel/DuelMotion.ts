import type {Fighter} from '../../combat/Fighter';
import {comboArt} from '../../combat/combos';
import {contactWindows} from '../../combat/contactBeat';
import {sampleChannel,sampleFace} from '../../combat/moveScript';
import type {MoveData} from '../../combat/types';
import {PIXEL_ART_SCALE as S} from './PixelBackground';
import {isCrouched,type SpriteAssets,type SpriteFrame} from './SpeciesSprite';
import {uniqueTips} from './UniqueTips';

export interface Pose {assets:SpriteAssets;frame:SpriteFrame;x:number;y:number;dir?:1|-1;lean?:number;sole?:number;u?:number;v?:number}
const clamp=(x:number,l:number,h:number)=>Math.max(l,Math.min(h,x));
const unit=(x:number)=>clamp(x,0,1);
const grid=(x:number)=>Math.round(x/S)*S;
const base:Record<string,number[][]>={
  ankylosaurus:[[70,-47],[90,-12],[76,-35]],brachiosaurus:[[121,-100],[90,-12],[134,-101]],
  carnotaurus:[[70,-64],[64,-55],[65,-43]],dilophosaurus:[[53,-47],[43,-44],[50,-45]],
  pachycephalosaurus:[[62,-53],[52,-37],[59,-36]],pteranodon:[[58,-47],[53,-3],[58,-34]],
  spinosaurus:[[86,-80],[67,-36],[93,-61]],stegosaurus:[[82,-37],[82,-37],[92,-30]],
  therizinosaurus:[[74,-45],[52,-38],[75,-54]],tyrannosaurus:[[79,-78],[69,-34],[80,-60]],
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
  return {h,i,step,wind,back,follow};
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
const swaps:Record<string,Record<number,number>>={pachycephalosaurus:{54:31,55:24},stegosaurus:{56:18,57:19}};
/** 잡을 때 꼬리로 찌르지 않고 머리를 내밀게 한다. */
const grabSwaps:Record<string,Record<number,number>>={stegosaurus:{64:63,65:63},ankylosaurus:{64:63,65:63}};
/** 트리케라톱스 52~67번은 몸이 얼룩지고 어두운 그림이라, 네 기술 모두 밝은 그림으로 짠다. [그림 8장, 때리는 끝점]. */
export const ownCommands:Record<string,Record<string,readonly [readonly number[],readonly [number,number]]>>={triceratops:{
  smash:[[22,26,27,28,25,25,24,22],[74,-48]],rush:[[2,4,32,33,34,35,36,37],[66,-64]],
  grab:[[22,23,24,25,25,25,24,22],[74,-48]],rise:[[22,24,25,25,26,27,29,22],[74,-87]],
}};
const jawHeights=[43,51,60,68,76,85,93,102];
const paths=new WeakMap<NonNullable<Fighter['attack']>,{x:number;y:number;frame:number;row:number;lean:number;px:number;py:number;dive?:number}>();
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
  const {step,wind,h,back}=beat(m,t),g=s.grab,kind=m.kind==='light'?0:m.kind==='heavy'?1:2;
  const art=comboArt(id);
  const own=ownCommands[a.data.id]?.[id];
  const cmd=art?.poses??own?.[0]??commands[id]?.map(f=>(id==='grab'?grabSwaps:swaps)[a.data.id]?.[f]??f),counter=id==='ankylosaurus_special'&&r?.countered;
  const {frames,clips}=p.assets.manifest;
  const path=paths.get(atk)??{x:0,y:0,frame:-1,row:3,lean:0,px:a.x,py:a.y};
  let k=step;
  // 앞발을 들고 일어서는 그림은 잡기가 쓴다. 강공격은 네 발로 딛고 받는다.
  if(id==='triceratops_heavy')k=[0,1,2,3,4,4,7,0][step];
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
  p.frame=frames[cmd?cmd[k]:counter?68+k:clips[kind===0?'light':kind===1?'strong':'special'].frames[k]];
  if(art?.windup&&t<h.from)p.frame=frames[art.windup[Math.min(art.windup.length-1,Math.floor(t*art.windup.length/h.from))]];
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
    p.frame={x:pose*208,y:(path.row+(a.useAlternatePalette?8:0))*160,w:208,h:160,anchor:{x:104,y:144},source:'bite.png'};
  }
  const jawPose=p.frame.x/208;
  const tip=jaw?[jawPose===4?87:89,(jawPose===3?[40,48,56,65,73,82,90,99]:jawHeights)[path.row]-144]:art?art.tip:own?own[1]:cmd?base[a.data.id][id==='smash'||id==='rise'?1:0]:
    id==='dilophosaurus_heavy'?[48,-72]:pair?.[k===5?1:0]??contactArt[a.data.id][kind];
  const area=id==='brachiosaurus_special'||(id==='ankylosaurus_special'&&!counter)||id.startsWith('stegosaurus_')&&kind!==0&&!art;
  const when=Math.max(t,h.from),dir=r?r.startFacing*sampleFace(s,when):a.facing;
  const channel=(f:number)=>r?sampleChannel(s,'x',f)+sampleChannel(s,'xr',f)*r.dashDistance+sampleChannel(s,'xw',f)*r.wallDistance+sampleChannel(s,'xo',f)*r.opponentGap:0;
  const root=a.x+(r?.startFacing??dir)*(channel(when)-channel(t));
  const naturalY=Math.min(0,a.y+sampleChannel(s,'y',when)-sampleChannel(s,'y',t));
  const spin=id==='therizinosaurus_special';
  const travel=id==='velociraptor_special'||id==='carnotaurus_special';
  const forward=travel?(root<d.x?1:-1):dir;
  p.dir=travel?(a.x<d.x?1:-1):a.facing;
  if(spin)p.dir=r?.startFacing??a.facing;
  const weight=area?0:jaw&&a.holding?1:(t<h.from?(spin?unit(t/14):wind):1-unit(back*2));
  const lead=id==='therizinosaurus_heavy'&&t>14;
  const nextTip=lead?uniqueTips.therizinosaurus_heavy[1]:tip;
  const maxHeight=Math.min((d.y-hurt.top)/S-5,near.anchor.y-11,lead?target.frame.anchor.y*.65:Infinity,low?46:Infinity,counter?68:Infinity);
  const contactFrame=frames[cmd?cmd[4]:counter?72:clips[kind===0?'light':kind===1?'strong':'special'].frames[lead?5:4]];
  let tilt=0;
  if(!area&&!jaw&&nextTip[0]>=20) {
    // Pick a full-body pitch for the incoming key pose by pivoting about
    // its supporting foot. Never lower feet through the floor.
    while(tilt<.72 && support({...p,frame:contactFrame},tilt)-nextTip[0]*Math.sin(tilt)-nextTip[1]*Math.cos(tilt)>maxHeight)tilt+=1/32;
  }
  const goal=tilt*(lead?unit((t-14)/7):weight);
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
  const thrust=aim-root-approach*S*tx;
  if(t!==path.frame){
    const span=id==='spinosaurus_special'?680:390;
    const xGoal=weight*clamp(thrust,-span,span);
    const yGoal=weight*clamp(dy,-100,320);
    const rate=spin?56:kind===0||cmd?60:44;
    path.x+=clamp(xGoal-path.x,-rate,rate);path.y+=clamp(yGoal-path.y,-32,32);
    const speed=id==='velociraptor_special'?120:id==='carnotaurus_special'||id==='carnotaurus_heavy'?112:64;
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
    path.py+=clamp(Math.min(0,p.y+grid(path.y))-path.py,-56,56);
    path.frame=t;paths.set(atk,path);
  }
  p.x=path.px;p.y=path.py;ceiling(p);
  if(travel && active)p.dir=p.x<d.x?1:-1;
  if(area||(!active&&!a.holding))return;
  p.u=tip[0]+p.frame.anchor.x;p.v=tip[1]+p.frame.anchor.y;
  return {x:grid(p.x)+p.dir*S*tx,y:grid(p.y)+S*ty};
}
