import {castZombie} from './hitboxes.js'
export const COLLAPSE=.85, CORPSE_HOLD=10, SINK=.8
export const RADIUS=13.4, LAVA=-3.6, STEP=1/60
export const PITCH_LIMIT=Math.PI/2-.05
export const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export const direction=yaw=>[-Math.sin(yaw),-Math.cos(yaw)]
export const facing=(p,q)=>Math.atan2(p.x-q.x,p.z-q.z)
export function body(id,x,z,radius=.355) {
  return {id,x,z,y:0,yaw:0,pitch:0,vx:0,vz:0,vy:0,mx:0,mz:0,radius,cd:0,stun:0,
    hp:100,maxHp:100,fall:false,dead:false,age:0,hit:0,hitYaw:null,hitForce:0}
}
export function impulse(p,angle,strength,limit=23) {
  const [x,z]=direction(angle)
  p.vx+=x*strength;p.vz+=z*strength
  const cap=Math.max(1,Math.hypot(p.vx,p.vz)/limit)
  p.vx/=cap;p.vz/=cap
}
export function integrate(list,dt) {
  // Each substep travels less than half of the smallest collider radius, even at the impulse cap.
  const n=Math.ceil(dt*44/.13), h=dt/n
  // Separate overlapping spawn positions before applying any velocity.
  for(let k=-1;k<n;k++) {
    for(const a of list) {
      if(k<0||a.dead)continue
      const friction=Math.exp(-(a.fall?.74:4.45)*h)
      a.x+=(a.mx+a.vx)*h;a.z+=(a.mz+a.vz)*h
      a.vx*=friction;a.vz*=friction
      if(a.air||a.fall){
        a.vy-=18*h;a.y+=a.vy*h
        if(!a.fall&&a.y<=0&&Math.hypot(a.x,a.z)<=RADIUS)a.y=0
      }
      if(a.fall){
        // The outer retaining wall contains fast knockbacks within the lava basin.
        const r=Math.hypot(a.x,a.z)
        if(r>18.8){
          a.x*=18.8/r;a.z*=18.8/r
          a.vx*=-.16;a.vz*=-.16
        }
      }
    }
    for(let pass=0;pass<2;pass++)for(let i=0;i<list.length;i++){
      const a=list[i]
      if(a.fall||a.dead)continue
      for(let j=i+1;j<list.length;j++){
        const b=list[j]
        if(b.fall||b.dead||a.y>=b.y+(b.height||1.75)||b.y>=a.y+(a.height||1.75))continue
        const dx=b.x-a.x,dz=b.z-a.z,min=a.radius+b.radius
        if(dx*dx+dz*dz>=min*min)continue
        const d=Math.hypot(dx,dz),nx=d?dx/d:1,nz=d?dz/d:0
        const overlap=min-d,ratio=(b.mass||1)/((a.mass||1)+(b.mass||1))
        a.x-=nx*overlap*ratio;a.z-=nz*overlap*ratio
        b.x+=nx*overlap*(1-ratio);b.z+=nz*overlap*(1-ratio)
        const transfer=Math.max(0,(a.vx-b.vx)*nx+(a.vz-b.vz)*nz)*.51
        a.vx-=nx*transfer*2*ratio;a.vz-=nz*transfer*2*ratio
        b.vx+=nx*transfer*2*(1-ratio);b.vz+=nz*transfer*2*(1-ratio)
      }
    }
    // Anchor leaders at the last safe foothold, including during a fast dash.
    for(const a of list)if(a.boss&&!a.dead){
      const r=Math.hypot(a.x,a.z),limit=RADIUS-a.radius
      if(r>limit){
        a.x*=limit/r;a.z*=limit/r
        a.vx=a.vz=0
        if(a.motion==='special')a.connected=true
      }
    }
    for(const a of list)if(!a.dead&&!a.fall&&(!a.air||a.y<=0)&&Math.hypot(a.x,a.z)>RADIUS){
      a.fall=true;a.vx+=a.mx;a.vz+=a.mz;a.mx=a.mz=0
    }
  }
}
// Test iron, walls, survivor capsules and the animated zombie skeleton.
// Every candidate is compared using the distance to its nearest surface.
export function raycast(shooter,targets,yaw,pitch,range){
  const [x,z]=direction(yaw),c=Math.cos(pitch),s=Math.sin(pitch)
  const eye=shooter.y+(shooter.eye??1.58)
  const origin={x:shooter.x,y:eye,z:shooter.z},dir={x:x*c,y:s,z:z*c}
  const pointAt=t=>({x:shooter.x+t*dir.x,y:eye+t*s,z:shooter.z+t*dir.z})
  let best=range,victim=null,headshot=false,zone='torso',surface=null
  const floor=-eye/s,proj=x*shooter.x+z*shooter.z
  const wall=(Math.sqrt(proj*proj+20.2**2-shooter.x**2-shooter.z**2)-proj)/c
  if(s<0&&floor<best&&Math.hypot(pointAt(floor).x,pointAt(floor).z)<=RADIUS){best=floor;surface='floor'}
  if(wall<best&&eye+wall*s<8&&eye+wall*s>LAVA){best=wall;surface='wall'}
  for(const q of targets){
    const dx=q.x-shooter.x,dz=q.z-shooter.z,r=q.radius
    const along=dx*x+dz*z,side=dx*z-dz*x
    if(q.kind){
      if(along< -1.6||along>best+1.6||Math.abs(side)>1.6)continue
      const hit=castZombie(q,origin,dir,best)
      if(hit){best=hit.t;zone=hit.zone;headshot=zone==='head';victim=q}
      continue
    }
    if(along<0 || Math.abs(side)>r)continue
    const bottom=q.y+r,top=q.y+(q.height||1.75)-r
    let t=(along-Math.sqrt(Math.max(0,r*r-side*side)))/c
    const height=eye+t*s
    if(height<bottom||height>top) {
      const y=clamp(height,bottom,top)-eye
      const b=along*c+y*s,disc=b*b-dx*dx-dz*dz-y*y+r*r
      if(disc<0)continue
      t=b-Math.sqrt(disc)
    }
    if(t>=0&&t<best){best=t;victim=q;headshot=eye+t*s>top+.09}
  }
  return {victim,headshot,zone:headshot?'head':zone,t:best,point:pointAt(best),surface:victim?null:surface}
}
