/**
 * 보물 동굴 경기장의 도트 배경 3장을 그린다(손으로 정한 모양 + 고정된 난수라 늘 같은 그림이 나온다).
 *
 * node scripts/build-cave-stage.mjs  →  dev-art/stages/cave/
 * 끝나면 python3 scripts/build-stage-thumbs.py 로 미니 사진도 다시 만든다. playwright가 필요하다.
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = 'dev-art/stages/cave';
const FILES = { far: ['cave_far_960x360.png', 160], mid: ['cave_mid_736x360.png', 48], ground: ['cave_ground_832x360.png', 96] };

/** 브라우저 안에서 도는 그리기. */
function draw() {
 const rnd=(s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296})(77);
 const h=(x,y)=>{let n=Math.imul(x,374761393)+Math.imul(y,668265263)|0;n=Math.imul(n^n>>>13,1274126177);return((n^n>>>16)>>>0)/4294967296};
 const sm=t=>t*t*(3-2*t),vn=(x,y)=>{const a=Math.floor(x),b=Math.floor(y),u=sm(x-a),v=sm(y-b);return(h(a,b)*(1-u)+h(a+1,b)*u)*(1-v)+(h(a,b+1)*(1-u)+h(a+1,b+1)*u)*v};
 const fbm=(x,y)=>vn(x,y)*.55+vn(x*2.1+9,y*2.1+3)*.3+vn(x*4.3+5,y*4.3+7)*.15;
 // 가장 가까운 점까지: 각진 바위면
 const cell=(x,y)=>{let d1=9,d2=9,id=0;const a=Math.floor(x),b=Math.floor(y);for(let j=-1;j<2;j++)for(let i=-1;i<2;i++){const px=a+i+.15+.7*h(a+i,b+j),py=b+j+.15+.7*h(a+i+91,b+j+17),d=Math.hypot(px-x,py-y);if(d<d1){d2=d1;d1=d;id=h(a+i+7,b+j+55)}else if(d<d2)d2=d}return{e:d2-d1,id,d1}};
 const mk=(w)=>{const c=document.createElement('canvas');c.width=w;c.height=360;const g=c.getContext('2d');return{c,g,p:(x,y,col,a=1,b=1)=>{g.fillStyle=col;g.fillRect(Math.round(x),Math.round(y),a,b)}}};
 const F=mk(960),M=mk(736),G=mk(832);
 // --- 먼 배경 ---
 const deep=['#1a1838','#211f47','#2a2a5a','#34386f','#434d88','#5a6ba6'];
 const lx=480; // 빛이 드는 구멍
 for(let y=0;y<360;y++)for(let x=0;x<960;x++){
  const dx=Math.abs(x-lx-(y-20)*.18),beam=Math.max(0,1-dx/(38+y*.34)),n=fbm(x/46,y/34),k=cell(x/34+n,y/24);
  let v=1.0+n*1.6+(k.id-.5)*.9-(k.e<.07?1:0)+beam*1.6+Math.max(0,1-Math.hypot((x-lx)/260,(y-150)/150))*1.5;
  F.p(x,y,deep[Math.max(0,Math.min(5,Math.floor(v)))]);}
 // 천장 구멍과 햇살
 for(let y=0;y<30;y++)for(let x=lx-70;x<lx+70;x++){const r=Math.hypot((x-lx)/(52+8*vn(x/7,3)),(y+4)/(26+6*vn(x/9,8)));if(r<1)F.p(x,y,r<.7?'#fff3c4':r<.88?'#ffd98a':'#c79a6a')}
 F.g.save();for(const[o,w,a]of[[-26,30,.13],[8,22,.16],[34,12,.12]]){F.g.fillStyle=`rgba(255,226,150,${a})`;for(let y=6;y<300;y++)F.g.fillRect(Math.round(lx+o+(y)*.18-y*.05),y,Math.round(w+y*.16),1)}F.g.restore();
 // 층층이 앞으로 오는 바위벽
 const wall=(base,amp,sc,cols,seed)=>{for(let x=0;x<960;x++){const side=Math.pow(Math.min(1,Math.abs(x-lx)/440),1.5),top=base-side*amp-26*(fbm(x/sc,seed)-.5)*2-8*(vn(x/9,seed+4)-.5);for(let y=Math.max(0,Math.round(top));y<360;y++){const k=cell(x/26,y/19+seed),lit=(y-top<3?1.6:0)+(k.id-.5)*1.5-(k.e<.08?1.1:0)-(y-top)/120;F.p(x,y,cols[Math.max(0,Math.min(cols.length-1,Math.floor(1.6+lit)))])}}};
 wall(228,120,58,['#1c1b40','#252552','#303368','#414a86'],3);
 wall(266,150,40,['#151431','#1c1b40','#262650','#363a6c'],11);
 // 종유석
 const spike=(L,x,y0,len,w,dir,cols)=>{for(let i=0;i<len;i++){const t=i/len,ww=Math.max(1,Math.round(w*(1-t)**1.25+(h(x|0,i>>2)-.5)*1.6*(1-t)));const wob=Math.round((vn(i/9,x)-.5)*3);for(let q=0;q<ww;q++){const s=q/ww;L.p(x-ww/2+q+wob,y0+dir*i,cols[s<.14?0:s<.4?1:s<.75?2:3])}}};
 for(let i=0;i<46;i++){const x=rnd()*960;if(Math.abs(x-lx)<74)continue;spike(F,x,0,22+rnd()*74*Math.min(1,.4+Math.abs(x-lx)/400),7+rnd()*13,1,['#5a6ba6','#3b4280','#282a58','#191838'])}
 // 수정
 const pal={b:['#e8fbff','#8fe6f5','#3fb3d8','#2473a8','#164a78'],p:['#ffe9ff','#eda6f0','#b765d2','#7a3da0','#4b256c'],y:['#fffbdc','#ffe07a','#f2ab35','#b86d22','#753f1a'],w:['#ffffff','#e9eefb','#bcc6e6','#8790bd','#4d4f82']};
 const crystal=(L,x,y,len,w,ang,c)=>{const [w0,l,m,d,o]=pal[c],ux=Math.sin(ang),uy=-Math.cos(ang);const r=len+w;for(let j=-r;j<=2;j++)for(let i=-r;i<=r;i++){const a=i*ux+j*uy,b=i*-uy+j*ux;if(a<-1||a>len)continue;const half=a>len-w*1.15?(len-a)/1.15*.5:w/2;const e=half-Math.abs(b);if(e<0)continue;const s=b/(w/2);L.p(x+i,y+j,e<1?o:s<-.25?(a>len-w*1.15?w0:l):s<.28?(Math.abs(s-.2)<.1?l:m):d)}};
 const cluster=(L,x,y,n,size,c)=>{for(let i=0;i<n;i++){const t=n>1?(i/(n-1)-.5)*2:0,o=[...Array(n).keys()];const l=size*(1-.45*Math.abs(t))*(.75+rnd()*.4);crystal(L,x+t*size*.38,y,l,Math.max(5,size*.24),t*.62+(rnd()-.5)*.12,c)}};
 // 밑동은 바닥 층에 가려진다.
 for(const[x,y,n,s,c]of[[150,304,4,40,'p'],[352,303,3,26,'b'],[610,303,3,28,'p'],[806,304,4,44,'y']])cluster(F,x,y,n,s,c);
 for(const[x,y]of[[180,120],[205,150],[770,110],[812,146],[300,180],[690,186],[400,206],[560,210],[90,170],[900,180]]){F.p(x,y-1,'#bfe9ff',1,3);F.p(x-1,y,'#bfe9ff',3,1);F.p(x,y,'#ffffff')}
 // --- 가운데: 바위·수정·석영 ---
 const rk=['#a5a2c8','#77749f','#524f7c','#373560','#1c1a38'];
 const rock=(x,y,w,ht)=>{for(let j=-ht;j<=0;j++)for(let i=-w;i<=w;i++){const top=ht*(1-Math.pow(Math.abs(i/w),2.4))*(.82+.3*vn((x+i)/8,y));if(-j>top)continue;const k=cell((x+i)/11,(y+j)/9),edge=-j>top-1.4||Math.abs(i)>w-1;const lt=1.7+(i/w)*1.3+(j+ht)/ht*1.0+(k.id-.5)*1.4+(k.e<.1?.9:0);M.p(x+i,y+j,edge?rk[4]:rk[Math.max(0,Math.min(3,Math.floor(lt)))])}};
 const Y=300;
 cluster(M,70,Y-22,5,58,'b');rock(74,Y,52,30);cluster(M,112,Y,3,24,'p');
 spike(M,196,Y,64,24,-1,['#a5a2c8','#77749f','#524f7c','#2a2850']);rock(200,Y,24,12);
 rock(304,Y,18,9);cluster(M,304,Y-7,3,24,'y');
 cluster(M,520,Y,3,22,'b');rock(502,Y,18,9);
 cluster(M,664,Y-26,5,62,'p');rock(664,Y,58,34);cluster(M,618,Y,3,26,'b');
 spike(M,574,Y,48,18,-1,['#a5a2c8','#77749f','#524f7c','#2a2850']);
 // 저절로 자란 석영: 바위에 돋은 큰 수정 무리와, 반으로 쪼개져 속이 보이는 자수정 돌
 cluster(M,398,Y-10,7,54,'w');rock(398,Y,40,17);cluster(M,372,Y,3,20,'w');
 const geode=(x,y,w,ht)=>{for(let j=-ht;j<=ht;j++)for(let i=-w;i<=w;i++){const q=Math.hypot(i/w,j/ht)+(vn((x+i)/5,(y+j)/5)-.5)*.14;if(q>1||y+j>Y)continue;
  const k=cell((x+i)/5,(y+j)/5),up=j<0;let c;
  if(q>.9)c=rk[4];else if(q>.74)c=rk[up?(i<0?0:1):2];else if(q>.64)c='#f4eefc';else if(q>.56)c='#b9a2dc';
  else if(q>.2)c=k.e<.1?pal.p[4]:k.id>.72?pal.p[0]:k.id>.45?pal.p[1]:k.id>.2?pal.p[2]:pal.p[3];else c=k.e<.14?'#2a1440':pal.p[4];M.p(x+i,y+j,c)}};
 geode(458,Y-15,23,18);
 for(const[x,n]of[[432,6],[352,5],[486,5]])for(let i=0;i<n;i++){const q=x+(rnd()-.5)*24,t=2+rnd()*4|0;M.p(q,Y-t,pal.w[3],4,t);M.p(q,Y-t,pal.w[1],2,t);M.p(q,Y-t,pal.w[0])}
 // --- 바닥 ---
 const fl=['#2a2850','#383666','#4a487e','#605e98','#8683b8'];
 for(let y=296;y<360;y++)for(let x=0;x<832;x++){const d=(y-296)/64,sc=1+d*1.6,k=cell((x-416)/(26*sc)+40,Math.log(1+d*5)*4.2),lit=(k.id-.5)*1.7+(fbm(x/22,y/7)-.5)*1.4+Math.max(0,1-Math.abs(x-416)/230)*1.1;let v=2.1+lit-d*.9;if(k.e<.075)v=0;else if(k.e<.13)v+=.7;if(y<298)v=4;G.p(x,y,fl[Math.max(0,Math.min(4,Math.floor(v)))])}
 for(let i=0;i<26;i++){const x=rnd()*832,y=306+rnd()*46,c=['b','p','y'][i%3];G.p(x,y,pal[c][4],4,3);G.p(x,y,pal[c][2],3,2);G.p(x,y,pal[c][0])}
 return{far:F.c.toDataURL(),mid:M.c.toDataURL(),ground:G.c.toDataURL()}
}

const browser = await chromium.launch();
const page = await browser.newPage();
const art = await page.evaluate(draw);
await browser.close();
mkdirSync(OUT, { recursive: true });
const layers = {};
for (const [name, [file, pad]] of Object.entries(FILES)) {
  writeFileSync(`${OUT}/${file}`, Buffer.from(art[name].split(',')[1], 'base64'));
  layers[name] = { file, pad };
}
writeFileSync(`${OUT}/layers.json`, `${JSON.stringify({ stage: 'cave', native: [640, 360], standLine: 298, layers }, null, 1)}\n`);
