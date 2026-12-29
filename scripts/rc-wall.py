"""Compare two rc-play.py wall runs with the local palette sheets."""
import csv, json, sys
from functools import cache
from pathlib import Path
from PIL import Image

root = Path(sys.argv[1])
@cache
def bounds(file, s, t, w, h):
    with Image.open(Path('dev-art/species')/file) as im:
        return im.crop((s,t,s+w,t+h)).getchannel('A').getbbox()

def rect(box):
    _, file, s,t,w,h,x,y,X,Y = box
    assert abs(abs(X-x)-4*w)<.01 and abs(Y-y-4*h)<.01
    l,u,r,d = bounds(file,s,t,w,h)
    k = 4 if X>x else -4
    return min(x+l*k,x+r*k), y+u*4, 1920-max(x+l*k,x+r*k), 1080-y-d*4

summary=[]
for i in range(12):
    for side in ('L','R'):
        for move in (('rise',) if 'push' in sys.argv else ('heavy','rise','grab')):
            name=f'{i}-{side}-{move}.json'
            old,new=[json.loads((root/path/name).read_text()) for path in ('before','after')]
            assert len(old)==len(new) and all(r[1]=='idle' for r in new[-8:]), name
            margins=[]; safe=[]; pans=[]
            for j,(a,b) in enumerate(zip(old,new)):
                assert a[:10]==b[:10] and a[11:]==b[11:], (name,j,a,b)
                def pair(row):
                    boxes=row[10];assert len(boxes)==2
                    return sorted(boxes,key=lambda x:('_p2' in x[1])!=(side=='R'))
                before,after=pair(a),pair(b)
                delta=after[0][6]-before[0][6]
                for p,q in zip(before,after):
                    assert p[:6]==q[:6] and abs(q[6]-p[6]-delta)<.001 and abs(q[7]-p[7])<.001,(name,j)
                    l,u,r,d=rect(q);safe.append(min(l,u-96,r,d))
                pans.append(round(delta))
                margins.append([rect(p[0])[0 if side=='L' else 2] for p in (before,after)])
            damage=new[0][2]-new[-1][2]; assert damage>0
            if 'push' in sys.argv:
                assert all(r[9]==0 for r in new) and abs(new[-1][3]-new[0][3])>=59, name
            hit=next(j for j,r in enumerate(new) if r[2]<new[0][2])
            falls=[j for j,r in enumerate(new) if r[1]=='fallen']
            if move!='heavy': assert falls, name
            wake=next(j for j in range((falls or [hit])[-1]+1,len(new)) if new[j][1]=='idle')
            oldGap,newGap=zip(*margins)
            summary.append([new[0][0],side,move,len(new),damage,hit+1,falls[0]+1 if falls else '-',wake+1,
                round(min(oldGap),2),round(min(newGap),2),sum(g<-.5 for g in oldGap),sum(g<-.5 for g in newGap),
                round(min(safe),2),max(abs(y-x) for x,y in zip(pans,pans[1:])),round(max(abs(r[9]) for r in new),2)])
with (root/'wall.csv').open('w',encoding='utf-8-sig') as fp:
    out=csv.writer(fp);out.writerow('종 벽 기술 틱 피해 첫피해 다운시작 복귀 10차여백 11차여백 10차이탈틱 11차이탈틱 양측최소안전거리 보정최대변화 최대흔들림'.split());out.writerows(summary)
for col in (3,8,9,10,11,12,13,14):
    print(col, min(r[col] for r in summary),max(r[col] for r in summary),sum(r[col] for r in summary))
assert all(r[9]>=32 and r[12]>=0 and r[13]<=8 for r in summary)
