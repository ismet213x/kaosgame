import {clamp,direction,impulse} from './physics.js'

export const INSPECT=2.52, RECOVERY=1.05
export const kicks={
  ada:{duration:.57,contact:.39,roll:-.12},
  kor:{duration:.62,contact:.39,roll:.16},
  pars:{duration:.73,contact:.38,roll:.075}
}
export function resetMotion(p){
  Object.assign(p,{air:false,sprinting:false,duck:0,land:0,diving:false,diveTime:0,diveYaw:0,
    recover:0,connected:false,inspect:0,kicking:0,stride:0,airX:0,airZ:0,height:1.75,eye:1.58})
}
function ease(x){x=clamp(x,0,1);return x*x*(3-2*x)}
export function prone(p){
  return p.diving?ease(p.diveTime/.23):p.recover?ease(p.recover/.68):0
}
export function landing(p){
  const u=1-(p.land||0)/.34
  return Math.sin(2*Math.PI*u)*(1-u)**2
}
function desired(i,p){
  const [x,z]=direction(p.yaw)
  const speed=(p.block?2.1:p.duck>.15?2.04:p.aim?2.7:i.sprint?7.55:4.6)/Math.max(1,Math.hypot(i.x,i.z))
  return [(x*i.z-z*i.x)*speed,(z*i.z+x*i.x)*speed]
}
export function jump(p,i){
  if(p.air||p.recover||p.block||p.kicking)return false
  p.air=true;p.vy=6.06;p.land=0
  ;[p.airX,p.airZ]=desired(i,p)
  return true
}
export function launch(p){
  p.diveYaw=p.yaw;p.diving=true;p.diveTime=0;p.connected=false
  p.vy=Math.max(1.85,Math.min(3.9,p.vy))
  p.reload=p.inspect=p.kicking=0;p.aim=false;p.kickCD=1.9
  p.airX=p.airZ=0
}
export function locomotion(p,i,dt){
  for(const t of ['recover','inspect','kicking','land'])p[t]=Math.max(0,p[t]-dt)
  if(i.alt||i.fire)p.inspect=0
  p.duck+=clamp((i.crouch&&!p.air&&!p.recover?1:0)-p.duck,-dt*5.6,dt*6.6)
  p.sprinting=!!(i.sprint&&!p.block&&!p.aim&&p.duck<.15&&!p.recover&&!p.diving&&(i.x||i.z))
  const [x,z]=desired(i,p)
  if(p.diving){
    p.diveTime+=dt
    const [fx,fz]=direction(p.diveYaw)
    const speed=(p.connected?2.1:11.8)*Math.exp(-.67*p.diveTime)
    p.mx=fx*speed;p.mz=fz*speed
  }else if(p.air){
    // Preserve takeoff momentum, limit the change of direction in air.
    const dx=x-p.airX,dz=z-p.airZ
    const gain=Math.min(1,dt*(i.x||i.z?7.5:1.3)/Math.max(.001,Math.hypot(dx,dz)))
    p.airX+=dx*gain;p.airZ+=dz*gain
    p.mx=p.airX;p.mz=p.airZ
  }else if(!p.recover){
    p.mx=x;p.mz=z
    p.stride+=Math.hypot(x,z)*dt*(p.duck>.2?7.4:p.sprinting?3.96:4.95)
  }
  posture(p)
}
function posture(p){
  const flat=prone(p)
  p.height=(1.75-.51*p.duck)*(1-flat)+.72*flat
  p.eye=(1.58-.51*p.duck)*(1-flat)+(p.diving?.72:.36)*flat
}
// Test the extended feet every physics tick so a fast pass cannot skip a target.
export function resolveFlight(game,p){
  if(p.dead||p.fall)return
  if(p.diving&&!p.connected&&p.diveTime>=.11&&game.phase==='fight'){
    const [x,z]=direction(p.diveYaw)
    for(const q of game.targets(p)){
      const dx=q.x-p.x,dz=q.z-p.z,d=dx*x+dz*z
      if(d<.05||d>1.42+q.radius||Math.abs(dx*z-dz*x)>q.radius+.39||
        p.y+.32>q.y+(q.height||1.75)||p.y+1.1<q.y)continue
      game.damage(p,q,104,32,p.diveYaw,'dropkick')
      p.connected=true
    }
    if(p.connected)p.vy=Math.min(-2.4,p.vy)
  }
  if(!p.air||p.y>0||p.vy>0)return
  p.air=false;p.vy=p.y=0;p.land=.34
  if(p.diving){
    p.diving=false;p.recover=RECOVERY;p.mx=p.mz=0
    impulse(p,p.diveYaw,p.connected?3.1:6.2)
  }
  posture(p)
  game.emit('land',p,{heavy:!!p.recover})
}
