"""python scripts/rc-table.py path/to/duel.csv updated.csv"""
import csv,json,sys
from pathlib import Path
from PIL import Image
root=Path('dev-art/species')
with open(sys.argv[1],encoding='utf-8-sig') as src,open(sys.argv[2],'w',encoding='utf-8-sig') as dest:
    rows=csv.DictReader(src)
    writer=csv.DictWriter(dest,fieldnames=rows.fieldnames,lineterminator='\n');writer.writeheader()
    for r in rows:
        name=r['species'];folder=root/name
        f=json.loads((folder/'duel.json').read_text())['frames'][int(r['frameID'])]
        u,v=int(r['u']),int(r['v']);step=int(r['step0'])
        if name=='anky' and r['clip']=='strong':
            u=f['w']-1;v=f['h']-{3:102,4:12,5:11}[step]
            r.update(original5x=341,original5y=286,artU=u,artV=v)
        if r['clip']=='strong' and step==5 and name in ('brachio','ptera','velo'):
            r.update(artU=f['w']-1,artV=f['h']-{'brachio':12,'ptera':3,'velo':44}[name])
        if name=='anky':
            ax,ay=f['anchor'].values()
            r.update(atlasX=f['x']+u,atlasY=f['y']+v,u=u,v=v,ax=ax,ay=ay,edgeDx=u+1-ax,edgeDy=v-ay)
        if r['artU']!='':
            for sheet in ('duel.png','duel_p2.png'):
                with Image.open(folder/sheet) as im:
                    assert im.getpixel((f['x']+int(r['artU']),f['y']+int(r['artV'])))[3],r
        writer.writerow(r)
