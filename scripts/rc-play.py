"""Local static build QA. python scripts/rc-play.py 5225 [flow|cpu|video|retry|brachio|probe]."""
import base64,sys,subprocess
from playwright.sync_api import sync_playwright
port=sys.argv[1]; mode=sys.argv[2] if len(sys.argv)>2 else 'flow'
pw=sync_playwright().start()
b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--disable-dev-shm-usage'])
p=b.new_page(viewport={'width':960,'height':540}); ev=p.evaluate; k=p.keyboard
errors=[]; p.on('pageerror',lambda e:errors.append(str(e)))
p.on('response',lambda r:errors.append(r.url) if r.status>=400 else None)
if mode in ['probe','checks','contact','bounds','view','wall']:
 def probe(route):
  r=route.fetch(); data=r.text().replace('window.__dotPhase=this.match.phase','window.sc=this,window.m=this.match,window.__dotPhase=this.match.phase')
  route.fulfill(response=r,body=data)
 p.route('**/assets/game-*.js',probe)
if mode=='retry':
 pattern='**/'+sys.argv[3]+'/duel.png*';p.route(pattern,lambda r:r.abort())
p.add_init_script('''localStorage.setItem('dino-fighters.settings.v1',JSON.stringify({cpuDifficulty:'normal'}));
window.log=[];window.calls=[];window.bad=[];window.t=0;const play=HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play=function(){calls.push([t,this.src.split('/').pop().split('?')[0]]);return play.call(this)};
const draw=CanvasRenderingContext2D.prototype.drawImage;
CanvasRenderingContext2D.prototype.drawImage=function(im,...args){const s=im.src||'';
if(s.includes('/assets/characters/')||s.includes('/assets/stages/'))bad.push(s);
if(this.canvas.id==='game'&&s.includes('/species/')&&args.length===8){
 const [sx,sy,w,h,x,y,dw,dh]=args,M=this.getTransform(),P=M.transformPoint({x,y}),Q=M.transformPoint({x:x+dw,y:y+dh});
 (window.boxes??=[]).push([t,s.split('/').slice(-2).join('/').split('?')[0],sx,sy,w,h,P.x,P.y,Q.x,Q.y]);}
if(this.canvas.width===1920&&s.includes('/species/'))log.push([t,s.split('/').slice(-2).join('/').split('?')[0],args[0],args[1]]);
return draw.call(this,im,...args)}''')
p.goto('http://127.0.0.1:'+port+'/')
def scene(name):p.wait_for_function('window.__dotScene==="'+name+'Scene"',timeout=9000);p.wait_for_timeout(380)
def tap(key):k.press(key,delay=30);p.wait_for_timeout(85)
scene('Title');tap('f');scene('Mode')
if mode!='cpu':tap('s')
tap('f');scene('CharacterSelect')
if mode in ('contact','bounds','wall'):
 for i,n in enumerate(map(int,sys.argv[3:5])):
  if n>=6:tap(['s','ArrowDown'][i])
  for _ in range((n-i)%6):tap(['d','ArrowRight'][i])
if mode=='brachio':
 for key in ['s','a','a','ArrowDown','ArrowLeft','ArrowLeft']:tap(key)
if mode=='bounds':p.screenshot(path=sys.argv[5]+'/select.jpg')
tap('f')
if mode!='cpu':tap('j')
scene('StageSelect');tap('f');scene('Vs')
if mode=='retry':
 p.wait_for_timeout(2400); assert ev('window.__dotScene')=='VsScene';p.unroute(pattern);ev('window.boxes=[]');tap('f')
scene('Battle')
if mode=='retry' or (mode=='bounds' and sys.argv[3:5]==['5','5']):p.screenshot(path=sys.argv[4] if mode=='retry' else sys.argv[5]+'/intro.jpg')
p.wait_for_function('window.__dotPhase==="fight"',timeout=9000)
ev('''()=>{let n=0;const q=[];window.requestAnimationFrame=fn=>q.push(fn);
window.run=(ticks,images=false)=>{if(!n)n=performance.now();let out=[];for(let j=0;j<ticks;j++){
t++;n+=16.66668;q.splice(0).forEach(fn=>fn(n));if(images&&t%2===0)out.push(shot());}return out};
const c=document.createElement('canvas');c.width=960;c.height=540;window.shot=()=>{c.getContext('2d').drawImage(document.querySelector('#game'),0,0,960,540);return c.toDataURL('image/jpeg',.95).split(',')[1]}}''')
p.wait_for_timeout(100);ev('run(6);t=0;calls=[]');held=set(); video=mode=='video'
if video:out=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','image2pipe','-r','30','-i','-','-pix_fmt','yuv420p','-preset','veryfast','-crf','15','/tmp/opencode/rc'+port+'.mp4'],stdin=subprocess.PIPE)
def tick(n,*keys):
 global held
 for key in held-set(keys):k.up(key)
 for key in set(keys)-held:k.down(key)
 held=set(keys)
 for im in ev('([n,v])=>run(n,v)',[n,video]):out.stdin.write(base64.b64decode(im))
def info():print(ev('[t,__dotScene,__dotPhase,__dotHealth,window.m?.fighters.map(f=>[f.x,f.state,f.attack?.move.id,f.attack?.frame,f.throwGrace])]'),flush=True)
if mode=='retry':
 first=ev('boxes.slice(boxes.findIndex(b=>b[4]>48 && Math.abs(b[8]-b[6])===4*b[4])).slice(0,4)')
 print(first);assert len(first)==4 and [b[4] for b in first[2:]]==[48,48] and {b[1] for b in first[2:]}=={'trex/duel.png','trike/duel.png'}
elif mode=='wall':
 from pathlib import Path
 import json
 root=Path(sys.argv[5]);root.mkdir(exist_ok=True,parents=True)
 for side in [1,-1]:
  down,front,up,heavy,light=('s','d','w','g','f') if side==1 else ('ArrowDown','ArrowLeft','ArrowUp','k','j')
  moving='push' in sys.argv[6:]
  for move in (('rise',) if moving else ('heavy','rise','grab')):
   tick(8);ev('''s=>{window.A=m.fighters[+(s<0)];window.B=A.opponent;B.resetForRound(s*3000,-s);B.clampToArena();A.resetForRound(B.x-s*(A.hurtFront+B.hurtFront),s);m.timerFrames=5400;sc.elapsed=1;sc.shakeStrength=0;sc.spriteStage.clocks.forEach(c=>c.reset())}''',side);tick(24)
   if moving:
    ev('s=>{A.x-=s*60;B.x-=s*60;sc.context.settings.update({screenShake:false})}',side);tick(12)
   name=f'{sys.argv[3]}-{"R" if side==1 else "L"}-{move}';rows=[]
   seq={'heavy':[[heavy]]*3,'grab':[[down,light,heavy]]*2,'rise':[[down]]*3+[[down,front]]*3+[[front]]*3+[[front,up]]*3+[[up]]*2+[[up,heavy]]*2}[move]
   ev('boxes=[];t=0');frames=root/name
   record=len(sys.argv)>6 and name in sys.argv[6:]
   if record:frames.mkdir(exist_ok=True)
   for j in range(240):
    tick(1,*(seq[j] if j<len(seq) else []))
    row=ev('''[B.data.id,B.state,B.health,B.x,B.y,A.x,A.y,A.attack?.move.id,A.attack?.frame,sc.shakeOffset().x,boxes.splice(0).filter(b=>b[4]>48),sc.spriteStage.contact(A.player),B.hitstopFrames]''');rows.append(row)
    if record:(frames/f'{j:03}.jpg').write_bytes(base64.b64decode(ev('shot()')))
    if j>105 and all(r[1]=='idle' and not r[7] for r in rows[-8:]):break
   print(name,rows[0][0],set(r[1] for r in rows),rows[0][2]-rows[-1][2],flush=True)
   (root/(name+'.json')).write_text(json.dumps(rows))
elif mode=='view':
 from pathlib import Path
 root=Path(sys.argv[3]);root.mkdir(exist_ok=True)
 def shot(name): (root/(name+'.jpg')).write_bytes(base64.b64decode(ev('shot()')))
 tick(2,'Escape');tick(30);shot('pause');tick(2,'Escape');tick(12)
 def reset(corner=False):
  tick(2);ev('''corner=>{window.A=m.fighters[0];window.B=m.fighters[1];const w=A.hurtFront+B.hurtFront;B.resetForRound(corner?3000:960+w/2,-1);B.clampToArena();A.resetForRound(B.x-w,1)}''',corner);tick(2)
 tick(20,'w');shot('jump');tick(45);reset()
 tick(1,'f','g','ArrowDown');tick(11,'ArrowDown');shot('guard');info();assert ev('B.state==="guard"');tick(50)
 reset();tick(2,'s','f','g','ArrowUp');tick(44,'s');tick(2,'s','j');tick(8,'s');shot('punish');info();assert ev('B.punishFrames>0');tick(55)
 reset(True);tick(3,'g');tick(11);shot('corner');info()
elif mode=='bounds':
 from pathlib import Path
 import json
 root=Path(sys.argv[5]); seat=int(sys.argv[6]); key=['g','k'][seat]
 tick(70,'d','ArrowLeft');tick(5);ev('boxes=[];t=0');rows=[]
 for j in range(180):
  tick(1,*([key] if j<3 else []))
  row=ev('''i=>{let a=m.fighters[i],b=m.fighters[1-i],pose=sc.spriteStage.poses.get(a);return [a.data.id,a.attack?.frame,b.health,a.hitstopFrames,sc.spriteStage.contact(b.player),boxes.splice(0),pose.frame.source]}''',seat);rows.append(row)
  if len(sys.argv)>7 and j<78:(root/f'{j+1:03}.jpg').write_bytes(base64.b64decode(ev('shot()')))
  if j>5 and row[1]==None:break
 assert rows[2][1] and not rows[-1][1]
 (root/'rows.json').write_text(json.dumps(rows));print(rows[13],len(rows))
elif mode=='contact':
 from pathlib import Path
 import json
 directory=Path(sys.argv[5]);directory.mkdir(exist_ok=True)
 ev('''()=>{window.sample=()=>m.fighters.map(f=>{const {x,y,frame:r}=sc.spriteStage.poses.get(f);return [f.data.id, f.attack?.frame, f.hitstopFrames, f.health, f.x,f.y,x,y,r.source,sc.spriteStage.contact(1-f.player),f.facing,f.useAlternatePalette]})}''')
 for seat in [0,1]:
  for gap in map(int,sys.argv[6:]):
   tick(2);ev('''([i,g])=>{const [a,b]=m.fighters;const w=(a.hurtFront+b.hurtFront+g)/2;a.resetForRound(960-w,1);b.resetForRound(960+w,-1);m.timerFrames=5400}''',[seat,gap]);tick(4)
   name=directory/('%s-%s-%s-%s'%(*sys.argv[3:5],seat,gap));rows=[]
   if gap==0:pipe=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','image2pipe','-r','20','-i','-','-pix_fmt','yuv420p','-preset','veryfast','-crf','15',str(name)+'.mp4'],stdin=subprocess.PIPE)
   for j in range(78):
    tick(1,*([['g','k'][seat]] if 3<=j<5 else []));rows.append(ev('sample()'))
    if gap==0:pipe.stdin.write(base64.b64decode(ev('shot()')))
   if gap==0:pipe.stdin.close();assert pipe.wait()==0
   name.with_suffix('.json').write_text(json.dumps(rows))
   a=[row[seat] for row in rows];defender=[row[1-seat] for row in rows];hit=next((j for j,v in enumerate(defender) if v[3]<defender[0][3]),None)
   print(name,hit,a[hit] if hit else '-',max(abs((u[6]-u[4])-(v[6]-v[4])) for u,v in zip(a,a[1:])),flush=True)
elif mode=='checks':
 for seat in [0,1]:
  for side in [1,-1]:
   left,right,up,down,light,heavy=('a','d','w','s','f','g') if not seat else ('ArrowLeft','ArrowRight','ArrowUp','ArrowDown','j','k')
   otherUp,otherDown,otherLight,otherHeavy=('w','s','f','g') if seat else ('ArrowUp','ArrowDown','j','k')
   front,back=(right,left) if side==1 else (left,right)
   def setup(gap=0):
    tick(2);ev('''([i,s,g])=>{window.A=m.fighters[i];window.B=m.fighters[1-i];const w=(A.hurtFront+B.hurtFront+g)/2;A.resetForRound(960-s*w,s);B.resetForRound(960+s*w,-s);m.timerFrames=5400}''',[seat,side,gap]);tick(2)
   def check(s):
    if not ev(s):info();raise AssertionError((seat,side,s))
   setup();tick(1,light);tick(1,light,heavy);check('A.attack.move.name==="강타"');tick(65,light,heavy);check('!A.attack && B.health<B.maxHealth')
   setup();tick(1,down,light,heavy,otherDown);tick(7,otherDown);check('B.heldBy===A');tick(15);check('B.health<B.maxHealth && !B.onGround')
   setup(220);tick(12,down,light,heavy);check('A.recovering && A.attack.move.id==="grab"');tick(55);check('!A.attack')
   for x in [back,front]:
    setup(130);ev('window.x0=A.x');tick(2,x);tick(2);tick(4,x);check('A.dashFrames>0 && (A.x-x0)*A.facing'+('>0' if x==front else '<0'))
   tick(1,heavy);check('A.attack.move.id==="rush"');tick(12);check('B.health<B.maxHealth')
   setup();tick(3,down);tick(3,down,front);tick(3,front);tick(3,front,up);tick(2,up);check('A.onGround');tick(1,up,heavy);check('A.attack.move.id==="rise"');tick(36);check('A.onGround && B.y < -140')
   setup();tick(1,up);check('A.y<0');setup();tick(1,down,heavy);check('A.attack.move.kind==="heavy" && A.attack.move.id!=="rise"')
   setup();tick(3,down);tick(3,down,back);tick(3,back);tick(3,back,up);tick(2,up,heavy);check('!A.onGround && !A.attack')
   setup();tick(3,front);tick(2,back);tick(2,front);check('!A.dashFrames')
   setup();tick(1,light);tick(4);tick(1,heavy,light);tick(7);check('A.attack.move.kind==="light"')
   setup();tick(1,light);tick(5);tick(1,heavy);tick(6);check('A.attack.move.kind==="heavy" && A.attack.move.id!=="smash"')
   setup();tick(2,otherLight);tick(1,down,light,heavy);tick(7);check('A.health<A.maxHealth && !A.holding')
   setup();tick(2,down,light,heavy,otherUp);tick(44,down);check('A.recovering && B.onGround');tick(2,down,otherLight,otherHeavy);tick(12,down);check('A.health<A.maxHealth')
   setup();tick(1,light,heavy,otherDown);tick(11,otherDown);check('B.state==="guard"');ev('A.endAttack();A.hitstopFrames=0;B.hitstopFrames=0');tick(1,down,light,heavy);tick(8,otherDown);check('!A.holding && A.recovering')
   setup();ev('B.x=A.facing*3000;B.clampToArena();A.x=B.x-A.facing*640');tick(1,down,light,heavy,otherDown)
   for j in range(100):
    tick(1,front)
    if ev('B.throwGrace'):break
   check('B.throwGrace===13 && B.health<B.maxHealth && Math.abs(A.x-B.x)<A.hurtFront+B.hurtFront+46');tick(1,down,light,heavy,otherDown);tick(8,otherDown);check('A.recovering && !A.holding');tick(1,otherLight);tick(8);check('A.health<A.maxHealth')
   print('PASS',seat+1,side,flush=True)
elif mode in ['video','probe']:
 tick(12);tick(2,'Escape');tick(64);tick(2,'Escape');tick(12)
 tick(2,'s','f','g');tick(66);info()
 tick(36,'d','ArrowLeft');tick(6);tick(2,'f');tick(40);info()
 tick(24,'d','ArrowLeft');tick(6);tick(2,'f','g','ArrowDown');tick(46,'ArrowDown');info()
 tick(24,'d','ArrowLeft');tick(6);tick(2,'s','f','g','ArrowUp');tick(44,'s');info()
 tick(2,'s','j','k');tick(56,'s');info()
 tick(36,'d','ArrowLeft');tick(6);tick(2,'s','g','f','ArrowDown');tick(70);info()
 tick(36,'d','ArrowLeft');tick(6)
 for keys in [('ArrowDown',),('ArrowDown','ArrowLeft'),('ArrowLeft',),('ArrowLeft','ArrowUp'),('ArrowUp','k')]:tick(4,*keys)
 tick(80);info()
 if video:out.stdin.close();assert out.wait()==0
 print(ev('calls.filter(([t,s])=>/whiff|hit|throw|block/.test(s)).map(([t,s])=>[t,s,log.find(a=>a[0]===t&&a[1].includes("bite"))?.[2]/208])'))
elif mode=='brachio':
 tick(60,'d','ArrowLeft');tick(5);tick(2,'g');tick(22);info();p.screenshot(path='/tmp/opencode/brachio5.jpg');tick(80);tick(46,'d','ArrowLeft');tick(4);tick(2,'k');tick(23);info();p.screenshot(path='/tmp/opencode/ptera5.jpg')
elif mode!='retry':
 for i in range(125):
  if ev('window.__dotScene')=='ResultScene':break
  if ev('__dotPhase')=='fight':tick(18,'d');tick(2,'f');tick(6);tick(2,'g');tick(22)
  else:tick(45)
 info();assert ev('window.__dotScene')=='ResultScene';tick(26);p.screenshot(path='/tmp/opencode/'+mode+'5.jpg');tick(2,'ArrowRight');tick(4);tick(2,'ArrowLeft');tick(4);tick(2,'f');tick(12);tick(110);info();assert ev('__dotScene==="BattleScene" && __dotPhase==="fight"')
print('errors',errors,'legacy',ev('[...new Set(bad)].slice(0,5)'),'sheets',ev('[...new Set(log.map(r=>r[1]))]'));assert not errors and (mode=='video' or not ev('bad.length'));b.close();pw.stop()
