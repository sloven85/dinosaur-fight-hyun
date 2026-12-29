"""Consume rc-play bounds logs. Test actual nontransparent bounds, not padded cells."""
import csv,sys,json
from pathlib import Path
from PIL import Image
from functools import cache
@cache
def alpha(file):return Image.open(Path('dev-art/species')/file).getchannel('A')
def rect(b):
 _,file,s,t,w,h,x,y,X,Y=b
 assert abs(abs(X-x)-4*w)<.01 and abs(Y-y-4*h)<.01
 l,u,r,d=alpha(file).crop((s,t,s+w,t+h)).getbbox();k=4 if X>x else -4
 return min(x+l*k,x+r*k),y+u*4,max(x+l*k,x+r*k),y+d*4
out=csv.writer(sys.stdout,lineterminator='\n');out.writerow(['case','id','ticks','left','top','right','bottom','covered','firstDamage','minShared','targetCovered'])
def points(b):
 _,file,s,t,w,h,x,y,X,Y=b
 pixels=alpha(file).crop((s,t,s+w,t+h));k=1 if X>x else -1
 return {(round(x/4)+k*i-(k<0),round(y/4)+j) for j in range(h) for i in range(w) if pixels.getpixel((i,j))}
for f in sorted(Path(sys.argv[1]).glob('*/rows.json')):
 name=f.parent.name;rows=json.loads(f.read_text());aa=[];dd=[];over=[];hit=0
 for tick,(id,frame,hp,stop,pt,boxes,src) in enumerate(rows,1):
  bodies=[b for b in boxes if b[4]>48];assert len(bodies)==2,(name,tick,bodies)
  if id=='triceratops':a,d=sorted(bodies,key=lambda b:('_p2' in b[1])==name.endswith('r'))[::-1]
  else:a,d=sorted(bodies,key=lambda b:'trike/' in b[1])
  aa.append(rect(a));dd.append(rect(d))
  if hp<rows[0][2] and not hit:hit=tick
  if hit and tick==hit+len(over) and stop:over.append(len(points(a)&points(d)))
 def bad(rs):return sum(l<0 or t<96 or r>1920 or b>1080 for l,t,r,b in rs)
 out.writerow([name,id,len(rows),*[round(fn(vals),2) for fn,vals in zip([min,min,max,max],zip(*aa))],bad(aa),hit,min(over,default='-'),bad(dd)])
