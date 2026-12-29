"""Run from the matching build's source tree on rc-play.py contact traces."""
import csv,json,sys
from pathlib import Path
from functools import cache
import numpy as np
from PIL import Image

root=Path('dev-art/species')
folders={v['character']:k for k,v in json.loads((root/'index.json').read_text())['species'].items()}
@cache
def art(name):
    r=root/name
    m=json.loads((r/'duel.json').read_text())
    a,b=[np.asarray(Image.open(r/m[k]))[:,:,3] for k in ['image','p2Image']]
    assert np.array_equal(a,b)
    return m,a

def pose(row):
    m,im=art(folders[row[0]])
    f=next(f for f in m['frames'] if f['source']==row[8]); x,y,w,h=map(f.get,'xywh')
    mask=im[y:y+h,x:x+w]>0
    left=round(row[6]/4)-(f['anchor']['x'] if row[10]==1 else w-f['anchor']['x'])
    return mask[:,::row[10]],left,round(row[7]/4)-f['anchor']['y']

def check(rows,i):
    a=[r[i] for r in rows]; d=[r[1-i] for r in rows]
    j=next(j for j,v in enumerate(d) if v[3]<d[0][3]); samples=[]
    for k in range(j,len(rows)):
        if not a[k][2]:break
        mask,x,y=pose(a[k]);other,l,t=pose(d[k]);p=a[k][9]
        v,u=np.where(mask);u+=x;v+=y
        near=(abs(u+.5-p['x']/4)<=6)&(abs(v+.5-p['y']/4)<=6)
        shared=(u>=l)&(v>=t)&(u<l+other.shape[1])&(v<t+other.shape[0])&near
        count=int(other[v[shared]-t,u[shared]-l].sum())
        samples.append(count)
    def jump(n):
        return round(max(abs(np.diff([r[n+2]-r[n] for r in a]))))
    foot=max(abs(y+np.where(mask)[0].max()+1) for mask,x,y in map(pose,[r for r in a if not r[5]]))
    return [a[j][0],d[j][0],a[j][10],a[j][1],len(samples),min(samples),jump(4),jump(5),foot]

if __name__=='__main__':
    for name in folders.values():art(name)
    path=Path(sys.argv[1]);out=csv.writer(sys.stdout,lineterminator='\n')
    out.writerow(['scenario','attack','target','dir','tick','stopFrames','minOverlap12x12','maxDxCorrection','maxDyCorrection','groundGapArt'])
    for file in sorted(path.glob('*.json')):
        rows=json.loads(file.read_text());i=int(file.stem.split('-')[2]);out.writerow([file.stem,*check(rows,i)])
