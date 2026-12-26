import {weapons} from './weapons.js'
import walker from './poses/walker.js'
import runner from './poses/runner.js'
import brute from './poses/brute.js'
import exploder from './poses/exploder.js'
import leaper from './poses/leaper.js'

const clips={walker,runner,brute,exploder,leaper}
export const multiplier=(zone,weapon)=>zone==='head'?(weapons[weapon]?.mag?2:1.4):zone==='torso'?1:.7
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
    const threshold=q.kind==='brute'?4:q.kind==='exploder'?3:2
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
  if(!p.hit||!p.zone)return
  const aHit=p.hitYaw-p.yaw,side=p.zone.slice(3)
  const impulse=Math.min(.45+(p.hitForce||0)*.061,1.24)
  const k=impulse*Math.sin(Math.PI*(1-Math.min(p.hit/.26,1))**.51)
  const dx=Math.sin(aHit)*k,dz=Math.cos(aHit)*k,sign=side==='L'?1:-1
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
function bendChain(bones,name,x,y,z){
  const [index,end]=branches[name],pivot=bones[index]
  const rad=Math.PI/180
  const cx=Math.cos(x*rad),sx=Math.sin(x*rad),cy=Math.cos(y*rad),sy=Math.sin(y*rad),cz=Math.cos(z*rad),sz=Math.sin(z*rad)
  function turn(b){
    const dx=b.x-pivot.x,dy=b.y-pivot.y,dz=b.z-pivot.z
    const rx=dx*cz-dy*sz,ry=dx*sz+dy*cz,rz=ry*sx+dz*cx
    b.x=pivot.x+cy*rx+sy*rz
    b.y=pivot.y+ry*cx-dz*sx
    b.z=pivot.z+cy*rz-sy*rx
  }
  for(let j=index+1;j<=end;j++)turn(bones[j])
  if(index>=1&&index<=3)turn(bones[16])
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
  if(q.hit||q.limp||(q.cut&legs))react(q,(...args)=>bendChain(bones,...args))
  for(const b of bones){
    const {x,z}=b
    b.x=q.x+c*x+s*z;b.y+=q.y;b.z=q.z-s*x+c*z
  }
  return bones
}

// Nearest intersection of a unit ray with the finite cylinder or either spherical cap.
function capsule(o,d,a,b,r){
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
export function castZombie(q,origin,dir,range){
  const b=joints(q),big=q.kind==='exploder',armor=q.kind==='brute'
  let t=range,zone=null
  function check(name,a,i,r){
    if(q.cut&parts[name])return
    const hit=capsule(origin,dir,b[a],b[i],r*q.scale)
    if(hit<t){t=hit;zone=name}
  }
  check('head',16,16,.147)
  check('torso',0,2,big?.30:armor?.208:.174)
  check('torso',2,3,.119)
  for(const [side,arm,leg] of [['L',4,10],['R',7,13]]){
    check('arm'+side,arm,arm+1,armor?.106:.081)
    check('arm'+side,arm+1,arm+2,.079)
    check('arm'+side,arm+2,arm+2,q.kind==='leaper'?.135:.095)
    check('leg'+side,leg,leg+1,.107)
    check('leg'+side,leg+1,leg+2,.087)
  }
  return zone?{zone,t}:null
}
