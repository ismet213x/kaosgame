// Authoritative special attacks. Solo and the room host run the same fixed steps.
import {distance,direction,facing,clamp,RADIUS} from './physics.js'
import {capsule,joints,legs,parts} from './hitboxes.js'

export const specials={
  riot:{hp:104,speed:1.53,scale:1.055,mass:1.73,radius:.404,damage:14,value:37,
    voice:89,pace:1.16,duration:1.06,contact:.50,reach:1.52,cooldown:2.24},
  spitter:{hp:74,speed:1.78,scale:1.025,mass:.94,radius:.352,damage:10,value:36,
    voice:241,pace:1.02,duration:1.20,contact:.575,reach:9.65,cooldown:4.32},
  crusher:{hp:263,speed:.99,scale:1.49,mass:4.7,radius:.651,damage:31,value:65,
    voice:42,pace:1.63,duration:1.64,contact:.62,reach:2.72,cooldown:3.03}
}
export function specialAt(wave,i){
  if(wave>=16&&i%(wave>=32?13:17)===7)return 'crusher'
  if(wave>=13&&i%(wave>=28?12:16)===6)return 'spitter'
  if(wave>=11&&i%(wave>=24?11:15)===4)return 'riot'
}
export const POOL_RADIUS=1.28,POOL_LIFE=2.15
const gravity=9.8
function launch(z,game){
  const {x,y,z:depth}=joints(z)[17] // animated lip locator
  const dx=z.aimX-x,dz=z.aimZ-depth
  const time=clamp(Math.hypot(dx,dz)/11,.27,.94)
  // The target is fixed during the inhale. The shot has no homing correction.
  z.acid={x,y,z:depth,vx:dx/time,vz:dz/time,vy:(.51-y)/time+gravity*time*.5,age:0}
  game.emit('spit',z,{x,y,z:depth})
}
function splash(z,game,victim){
  const a=z.acid
  if(victim)game.damage(z,victim,z.damage,2,Math.atan2(-a.vx,-a.vz),'acid')
  if(Math.hypot(a.x,a.z)>RADIUS){z.acid=null;return}
  game.emit('splash',z,{x:a.x,y:.045,z:a.z})
  z.acid={x:a.x,y:.023,z:a.z,pool:true,age:0,next:.39}
}
export function updateAcid(game,z,dt){
  const a=z.acid
  if(game.phase!=='fight'){z.acid=null;return}
  a.age+=dt
  if(a.pool){
    if(a.age>=POOL_LIFE){z.acid=null;return}
    if(a.age<a.next)return
    a.next+=.42
    for(const p of game.players){
      if(!p.fall&&!p.dead&&p.y<.17&&distance(a,p)<POOL_RADIUS+p.radius*.32)
        game.damage(z,p,4,0,facing(a,p),'acid')
    }
    return
  }
  // Sweep a sphere over the entire step, comparing player capsules with
  // the exact segment crossing of the grate. Never tunnel through a crouch.
  const dx=a.vx*dt,dy=(a.vy-.5*gravity*dt)*dt,dz=a.vz*dt
  const length=Math.hypot(dx,dy,dz)
  if(!length)return
  const dir={x:dx/length,y:dy/length,z:dz/length}
  let travel=length,victim=null,ground=false
  if(a.y+dy<=.077&&dy<0){
    travel=clamp((.077-a.y)/dir.y,0,length)
    ground=true
  }
  for(const p of game.players){
    if(p.dead||p.fall)continue
    const low={x:p.x,y:p.y+p.radius,z:p.z},high={...low,y:p.y+p.height-p.radius}
    const radius=p.radius+.11
    const inside=distance(a,p)**2+(a.y-clamp(a.y,low.y,high.y))**2<=radius**2
    const t=inside?0:capsule(a,dir,low,high,radius)
    if(t<=travel){travel=t;victim=p}
  }
  a.x+=dir.x*travel;a.y+=dir.y*travel;a.z+=dir.z*travel;a.vy-=gravity*dt
  if(victim||ground)splash(z,game,victim)
  else if(a.age>1.22)z.acid=null
}
function impact(z,players,game){
  if(z.kind==='spitter'){launch(z,game);return}
  const heavy=z.kind==='crusher'
  const unarmed=!!(z.cut&(heavy?parts.armR:parts.armL))
  const [x,d]=direction(z.yaw)
  const marker=joints(z)[17]
  if(unarmed){
    for(const p of players)if(distance(z,p)<1.38&&Math.cos(facing(z,p)-z.yaw)>.45)
      game.damage(z,p,9,5,z.yaw,'claw')
    return
  }
  if(heavy){
    const pt={x:marker.x,y:.041,z:marker.z}
    game.emit('slam',z,pt)
    for(const p of players){
      if(p.fall||p.dead)continue
      const along=(p.x-z.x)*x+(p.z-z.z)*d
      const side=Math.abs((p.x-z.x)*d-(p.z-z.z)*x)
      const direct=along>.48&&along<distance(z,pt)+.54&&side<.52+p.radius
      if(direct)game.damage(z,p,z.damage,18,z.yaw,'maul')
      else if(p.y<.27&&distance(pt,p)<1.62)
        game.damage(z,p,Math.round(z.damage*.42),9,facing(pt,p),'tremor')
    }
  }else{
    game.emit('bash',z,marker)
    for(const p of players){
      const dot=(p.x-z.x)*x+(p.z-z.z)*d
      if(dot>0&&distance(marker,p)<.8+p.radius&&p.y<marker.y+.43)
        game.damage(z,p,z.damage,17.5,z.yaw,'bash')
    }
  }
}
export function pursueSpecial(game,z,p,players,dt){
  const spec=specials[z.kind],heavy=z.kind==='crusher',ranged=z.kind==='spitter'
  const d=distance(z,p),missing=z.cut&legs
  if(z.action>0){
    z.action=Math.max(0,z.action-dt)
    z.motion='attack'
    z.phase=1-z.action/spec.duration
    if(z.wind&&z.phase>=spec.contact){
      z.wind=0
      impact(z,players,game)
    }
    return
  }
  z.yaw=facing(z,p)
  const unarmed=!ranged&&!!(z.cut&(heavy?parts.armR:parts.armL))
  if(d<=(unarmed?1.28:spec.reach)&&!z.cd&&!z.acid){
    z.motion='attack';z.phase=0;z.wind=spec.duration*spec.contact
    z.action=spec.duration;z.cd=spec.cooldown
    if(ranged){z.aimX=p.x;z.aimZ=p.z}
    game.emit('swing',z,{weapon:z.kind,period:spec.duration})
    return
  }
  const retreat=ranged&&d<3.65&&Math.hypot(z.x,z.z)<11.4
  const advance=d>(unarmed?1.07:ranged?8.35:heavy?1.94:1.22)
  const move=advance||retreat
  const fast=move&&!missing&&(retreat||!heavy&&d>9.9)
  const speed=z.speed*(z.limp?.39:missing?.48:fast?1.19:1)
  const old=z.cycle
  z.cycle=(old+dt*(move?Math.pow(speed/spec.speed,.66)/(spec.pace*(fast?.72:1)):.45))%1
  z.motion=move?(fast?'run':'walk'):'idle';z.phase=z.cycle
  if(!move)return
  const [x,y]=direction(z.yaw)
  const weight=heavy?1-.38*Math.abs(Math.sin(z.cycle*Math.PI*2))**7:1
  const pace=speed*weight*(retreat?-.61:1)
  z.mx=x*pace;z.mz=y*pace
  if(heavy&&((old<.25&&z.cycle>=.25)||(old<.75&&z.cycle>=.75)))game.emit('stomp',z,{weapon:z.kind})
}

