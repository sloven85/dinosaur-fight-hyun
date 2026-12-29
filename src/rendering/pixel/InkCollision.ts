import type { Projectile } from '../../combat/Match';
import type { Rect } from '../../combat/types';
import type { Pose } from './DuelMotion';
import { PIXEL_ART_SCALE as S } from './PixelBackground';

export interface Mask { width:number; height:number; data:Uint8ClampedArray }
export const shotNames=['spino_wave','trex_shockwave','stego_plate'].map(name=>`assets/effects/${name}.png`);

// Inverse of drawSpriteFrame. Use the pose sampled before either fighter reacts.
export function inkAt(p:Pose,x:number,y:number) {
  const f=p.frame, angle=p.lean??0, c=Math.cos(angle), s=Math.sin(angle);
  const dx=(x/S-Math.round(p.x/S))*(p.dir??1), dy=y/S-Math.round(p.y/S)+(p.sole??0);
  const u=Math.floor(dx*c+dy*s+f.anchor.x),v=Math.floor(dy*c-dx*s+f.anchor.y);
  return u>=0 && u<f.w && v>=0 && v<f.h && !!p.assets.pixels?.[4*((f.y+v)*p.assets.image.width+f.x+u)+3];
}

export function projectileInk(p:Projectile,target:Pose,hurt:Rect,mask?:Mask) {
  const grow=1+(p.spec.grow??0)*p.age,w=p.spec.w*grow,h=p.spec.h*grow;
  const scale=mask?Math.max(w/mask.width,h/mask.height):1;
  const angle=p.rotation*p.facing,c=Math.cos(angle),s=Math.sin(angle);
  const radius=mask?Math.hypot(mask.width,mask.height)*scale/2:Math.hypot(w,h)/2;
  const x0=Math.ceil((Math.max(hurt.left,p.x-radius)-S/2)/S)*S+S/2;
  const y0=Math.ceil((Math.max(hurt.top,p.y-radius)-S/2)/S)*S+S/2;
  const right=Math.min(hurt.right,p.x+radius),bottom=Math.min(hurt.bottom,p.y+radius);
  for(let y=y0;y<=bottom;y+=S)for(let x=x0;x<=right;x+=S){
    const dx=(x-p.x)*p.facing,dy=y-p.y,u=dx*c+dy*s,v=dy*c-dx*s;
    if(mask){
      const i=Math.floor(u/scale+mask.width/2),j=Math.floor(v/scale+mask.height/2);
      if(i<0||j<0||i>=mask.width||j>=mask.height||!mask.data[4*(j*mask.width+i)+3])continue;
    }else if(2*Math.abs(u)/w+2*Math.abs(v)/h>1)continue;
    if(inkAt(target,x,y))return {x,y};
  }
  return undefined;
}
