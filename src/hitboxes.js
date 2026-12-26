import {weapons} from './weapons.js'
import walker from './poses/walker.js'
import runner from './poses/runner.js'
import brute from './poses/brute.js'
import exploder from './poses/exploder.js'
import leaper from './poses/leaper.js'
import crusher from './poses/crusher.js'
import riot from './poses/riot.js'
import spitter from './poses/spitter.js'

import butcher from './poses/butcher.js'
import phantom from './poses/phantom.js'
import plague from './poses/plague.js'
import juggernaut from './poses/juggernaut.js'
import overlord from './poses/overlord.js'

const clips={walker,runner,brute,exploder,leaper,crusher,riot,spitter,butcher,phantom,plague,juggernaut,overlord}
export const multiplier=(zone,weapon)=>zone==='head'?(weapons[weapon]?.mag?2:1.2):zone==='torso'?1:.7
export const parts={armL:1,armR:2,legL:4,legR:8,head:16}
export const legs=parts.legL|parts.legR
const powerful=new Set(['sledge','katana','heavy','shotgun','ak','sniper'])

// Called after applying HP damage. A head hit must actually be lethal.
export function separate(q,zone,weapon){
  const bit=parts[zone]
  if(!bit||(q.cut&bit))return false
  if(zone==='head'){
    if(q.hp>0)return false
  }else{
    const hits=(q.wear[zone]||0)+1
    q.wear[zone]=hits
    const threshold=q.kind==='brute'||q.kind==='crusher'?4:q.kind==='exploder'?3:2
    if(!powerful.has(weapon)&&hits<threshold)return false
  }
  q.cut|=bit
  if(zone.startsWith('leg')){
    q.coil=0
    if((q.cut&legs)===legs)q.hp=0
  }
  return true
}

// Same anatomical rotations drive Three.js and follow-up shot colliders.
export function react(p,bend){
  if(p.limp){
    const side=p.lame||'L',u=Math.sin(Math.PI*p.limp)*(.68+.32*Math.cos(p.limp*25))
    bend('Thigh'+side,-20*u,0,0)
    bend('Shin'+side,34*u,0,0)
  }
  if(p.cut&legs){
    const sign=p.cut&parts.legL?1:-1
    const hop=Math.sin((p.phase||0)*Math.PI*2)
    bend('Spine',8+5*hop,0,sign*(12+6*hop))
    bend('Chest',-4,sign*8*hop,-sign*6)
  }
  if(p.kind==='riot'&&p.guard){
    const k=Math.sin((1-p.guard/.21)*Math.PI)
    bend('ForeL',-11*k,6*k,0)
    bend('Chest',-4*k,7*k,0)
  }
  if(!p.hit||!p.zone)return
  const aHit=p.hitYaw-p.yaw,side=p.zone.slice(3)
  const impulse=Math.min(.45+(p.hitForce||0)*.061,1.24)
  const k=impulse*Math.sin(Math.PI*(1-Math.min(p.hit/.26,1))**.51)
  const dx=Math.sin(aHit)*k,dz=Math.cos(aHit)*k,sign=side==='L'?1:-1
  if(p.boss){
    bend('Chest',-4*k,dx*11,3*k)
    if(p.zone==='head')bend('Head',dz*19,dx*15,0)
    else if(p.zone.startsWith('arm'))bend('Fore'+side,-dz*13,8*k*sign,0)
    else if(p.zone.startsWith('leg'))bend('Shin'+side,17*k,0,0)
    return
  }
  if(p.kind==='crusher'){
    bend('Chest',-8*k,14*k,-9*dx)
    bend('Hips',5*k,0,-5*dx)
  }else if(p.kind==='riot'){
    bend('Spine',-9*k,-15*k,11*k)
    bend('ArmR',-17*k,11*k,0)
  }else if(p.kind==='spitter'){
    bend('Chest',17*k,-7*k,13*k)
    bend('Head',-21*k,15*k,0)
    bend('ForeR',27*k,0,14*k)
  }
  if(p.zone==='head'){
    bend('Head',dz*54,dx*32,-dx*47)
    bend('Neck',dz*17,dx*14,-dx*15)
  }else if(p.zone==='torso'){
    bend('Spine',dz*29,dx*8,-dx*27)
    bend('Chest',dz*17,-dx*15,-dx*13)
  }else if(p.zone.startsWith('arm')){
    bend('Chest',0,-sign*dz*19,0)
    bend('Arm'+side,-dz*58,-sign*dz*45,sign*k*38)
    bend('Fore'+side,-dz*34,-sign*dz*26,0)
  }else{
    bend('Hips',11*k,0,-sign*14*k)
    bend('Shin'+side,36*k,0,0)
  }
}

const branches={Hips:[0,16],Spine:[1,9],Chest:[2,9],Neck:[3,3],Head:[3,3],
  ArmL:[4,6],ForeL:[5,6],ArmR:[7,9],ForeR:[8,9],ThighL:[10,12],ShinL:[11,12],ThighR:[13,15],ShinR:[14,15]}
function bendChain(bones,width,name,x,y,z){
  const [index,end]=branches[name],pivot=bones[index]
  const rad=Math.PI/180
  const cx=Math.cos(x*rad),sx=Math.sin(x*rad),cy=Math.cos(y*rad),sy=Math.sin(y*rad),cz=Math.cos(z*rad),sz=Math.sin(z*rad)
  function turn(b){
    // Undo the root's X/Z widening before applying a local bone rotation.
    const dx=b.x-pivot.x,dy=(b.y-pivot.y)*width,dz=b.z-pivot.z
    const rx=dx*cz-dy*sz,ry=dx*sz+dy*cz,rz=ry*sx+dz*cx
    b.x=pivot.x+cy*rx+sy*rz
    b.y=pivot.y+(ry*cx-dz*sx)/width
    b.z=pivot.z+cy*rz-sy*rx
  }
  for(let j=index+1;j<=end;j++)turn(bones[j])
  if(index>=1&&index<=3)turn(bones[16])
  // Extra locator tracks share the impulses of their parent branch.
  const tool=bones[17]?.parentIndex
  if(tool&&index<=tool&&end>=tool)for(let i=17;i<bones.length;i++)turn(bones[i])
}

// Blender's sampled armature uses millimetres and faces +Z in glTF coordinates.
export function joints(q){
  const set=clips[q.kind],frames=set[q.motion]||set.idle
  const time=(q.phase||0)*(frames.length-1),i=Math.floor(time)
  const a=frames[i],b=frames[i+1]||a,u=time-i
  const c=-Math.cos(q.yaw),s=-Math.sin(q.yaw)
  const sample=k=>(a[k]+(b[k]-a[k])*u)*.001
  const bones=[]
  for(let k=0;k<48;k+=3){
    bones.push({x:sample(k),y:sample(k+1),z:sample(k+2)})
  }
  const neck=bones[3]
  bones.push({...neck,y:neck.y+.115*q.scale})
  for(let k=48;k<a.length;k+=3){
    bones.push({x:sample(k),y:sample(k+1),z:sample(k+2),parentIndex:q.kind==='crusher'?9:q.kind==='riot'?6:3})
  }
  if(q.hit||q.limp||q.guard||(q.cut&legs))react(q,(...args)=>bendChain(bones,set.breadth||1,...args))
  for(const b of bones){
    const {x,z}=b
    b.x=q.x+c*x+s*z;b.y+=q.y;b.z=q.z-s*x+c*z
  }
  return bones
}

// Nearest intersection of a unit ray with the finite cylinder or either spherical cap.
export function capsule(o,d,a,b,r){
  const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z
  const u=o.x-a.x,v=o.y-a.y,w=o.z-a.z
  const l=x*x+y*y+z*z,h=x*d.x+y*d.y+z*d.z,f=x*u+y*v+z*w
  const k=d.x*u+d.y*v+d.z*w,m=u*u+v*v+w*w-r*r
  const A=l-h*h,B=l*k-f*h,C=l*m-f*f,D=B*B-A*C
  let best=Infinity
  if(D>=0&&A>1e-9){
    const t=(-B-Math.sqrt(D))/A,j=f+t*h
    if(t>=0&&j>=0&&j<=l)best=t
  }
  const first=k*k-m,second=(k-h)**2-(m+l-2*f)
  if(first>=0&&-k>=Math.sqrt(first))best=Math.min(best,-k-Math.sqrt(first))
  if(second>=0&&h-k>=Math.sqrt(second))best=Math.min(best,h-k-Math.sqrt(second))
  return best
}
// Project the incoming ray onto the moving shield rectangle. Its center,
// right edge and top are sampled from the same rigid skin as the visible plate.
function shieldHit(q,origin,dir,b){
  if(q.kind!=='riot'||q.cut&parts.armL||dir.x*Math.sin(q.yaw)+dir.z*Math.cos(q.yaw)<.48)return Infinity
  const c=b[17],edge=b[18],top=b[19]
  const x=edge.x-c.x,y=edge.y-c.y,z=edge.z-c.z
  const i=top.x-c.x,j=top.y-c.y,k=top.z-c.z
  const nx=y*k-z*j,ny=z*i-x*k,nz=x*j-y*i
  const denom=nx*dir.x+ny*dir.y+nz*dir.z
  if(Math.abs(denom)<1e-6)return Infinity
  const t=((c.x-origin.x)*nx+(c.y-origin.y)*ny+(c.z-origin.z)*nz)/denom
  if(t<0)return Infinity
  const dx=origin.x+dir.x*t-c.x,dy=origin.y+dir.y*t-c.y,dz=origin.z+dir.z*t-c.z
  const u=Math.abs(dx*x+dy*y+dz*z)/(x*x+y*y+z*z)
  const v=Math.abs(dx*i+dy*j+dz*k)/(i*i+j*j+k*k)
  return u<=1&&v<=(u>.81?.91:1)?t:Infinity
}
export function castZombie(q,origin,dir,range){
  const b=joints(q),big=q.kind==='exploder',armor=q.kind==='brute'||q.kind==='juggernaut'
  let t=range,zone=null
  const shield=shieldHit(q,origin,dir,b)
  if(shield<t){t=shield;zone='shield'}
  function check(name,a,i,r){
    if(q.cut&parts[name])return
    const hit=capsule(origin,dir,b[a],b[i],r*q.scale)
    if(hit<t){t=hit;zone=name}
  }
  check('head',16,16,.147)
  check('torso',0,2,big?.30:q.kind==='crusher'||q.kind==='butcher'?.238:q.kind==='juggernaut'?.274:armor?.208:.174)
  check('torso',2,3,.119)
  for(const [side,arm,leg] of [['L',4,10],['R',7,13]]){
    check('arm'+side,arm,arm+1,armor||q.kind==='crusher'?.106:.081)
    check('arm'+side,arm+1,arm+2,.079)
    check('arm'+side,arm+2,arm+2,q.kind==='leaper'?.135:.095)
    check('leg'+side,leg,leg+1,.107)
    check('leg'+side,leg+1,leg+2,.087)
  }
  return zone?{zone,t}:null
}
