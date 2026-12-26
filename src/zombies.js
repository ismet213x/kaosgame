import {specials,specialAt,pursueSpecial} from './special-zombies.js'
import {legs} from './hitboxes.js'
import {body, distance, direction, facing,clamp} from './physics.js'

export const strains={
  walker:{hp:60,speed:1.34,scale:1,mass:1,damage:9,value:18,wind:.37,pace:1.27,voice:107},
  runner:{hp:44,speed:2.78,scale:.94,mass:.69,damage:7,value:24,wind:.23,pace:.48,voice:179},
  brute:{hp:214,speed:1.05,scale:1.35,mass:3.9,damage:18,value:49,wind:.62,pace:1.55,voice:52},
  exploder:{hp:134,speed:1.26,scale:1.1,mass:1.66,damage:36,value:39,wind:.81,pace:1.32,voice:77},
  leaper:{hp:55,speed:2.07,scale:.96,mass:.57,damage:13,value:30,wind:.29,pace:.88,voice:232},
  ...specials
}
export function spawn(id,wave,index,count,players,variant) {
  const kind=variant??specialAt(wave,index)??(wave>=5&&index%(wave>=25?6:9)===0?'brute':
    wave>=9&&index%(wave>=28?7:11)===2?'exploder':
    wave>=6&&index%(wave>=19?5:8)===3?'leaper':
    wave>=3&&index%(wave>=16?3:4)===1?'runner':'walker')
  const type=strains[kind],size=type.scale
  let a=wave===1 ? (index-(count-1)/2)*.56 : index/count*Math.PI*2+wave*1.13
  const z=body(id,0,0,type.radius??(kind==='brute'?.56:kind==='exploder'?.48:kind==='runner'||kind==='leaper'?.307:.37))
  for(let i=0;i<14;i++){
    z.x=Math.sin(a)*11.8;z.z=-Math.cos(a)*11.8
    if(players.every(p=>distance(z,p)>4.5))break
    a+=.49
  }
  z.hp=z.maxHp=Math.round(type.hp*(1+.044*(wave-1)))
  return Object.assign(z,{kind,height:1.75*size,scale:size,wind:0,speed:type.speed*(1+.018*wave),
    damage:type.damage+Math.floor(wave/6),value:type.value,cd:.64,mass:type.mass,cycle:(index*.381)%1,
    motion:'idle',phase:0,limp:0,cut:0,wear:{},fuse:0,poise:0,breath:1+(index%9)*.36})
}
const alive=p=>!p.dead&&!p.fall
function animate(z,name,phase){
  z.motion=name;z.phase=clamp(phase,0,1)
}
export function pursue(z,players,dt,game){
  const signal=game.emit
  z.mx=z.mz=0
  const p=players.reduce((a,b)=>!a||distance(z,b)<distance(z,a)?b:a,null)
  const type=strains[z.kind],leap=z.kind==='leaper',heavy=z.kind==='brute'
  if(z.guard)z.guard=Math.max(0,z.guard-dt)
  z.limp=Math.max(0,z.limp-dt);z.poise=Math.max(0,z.poise-4*dt)
  z.breath-=dt
  if(z.breath<=0&&p&&distance(z,p)<13){
    signal('growl',z,{weapon:z.kind})
    z.breath=4.7+z.cycle*4.3
  }
  if(z.fuse){animate(z,'attack',1-z.fuse/type.wind);return}
  if(z.pounce){
    z.pounce+=dt
    animate(z,'pounce',z.pounce/.56)
    const [x,y]=direction(z.yaw)
    z.mx=x*z.launch;z.mz=y*z.launch
    if(p&&!z.connected&&distance(z,p)<1.19&&Math.abs(p.y-z.y)<1.05){
      z.connected=true;game.damage(z,p,z.damage,4);z.launch*=.28
    }
    if(z.y<=0&&z.vy<=0){
      z.air=false;z.pounce=z.vy=z.y=0;z.cd=.84
      signal('land',z,{weapon:z.kind})
    }
    return
  }
  if(!p||z.stun>0){
    z.wind=z.coil=z.action=0
    z.cycle=(z.cycle+dt*.46)%1;animate(z,'idle',z.cycle);return
  }
  if(specials[z.kind])return pursueSpecial(game,z,p,players,dt)
  const d=distance(z,p),reach=1.27*z.scale
  if(z.coil>0){
    z.coil-=dt;animate(z,'coil',1-z.coil/.43)
    if(z.coil<=0){
      z.pounce=.001;z.air=true;z.vy=5.15;z.connected=false
      signal('lunge',z,{weapon:z.kind})
    }
    return
  }
  if(z.action>0){
    z.action=Math.max(0,z.action-dt);animate(z,'attack',1-z.action/(2*type.wind))
    if(z.wind>0){
      z.wind-=dt
      if(z.wind<=0&&d<reach+.24&&Math.cos(facing(z,p)-z.yaw)>.42)game.damage(z,p,z.damage,heavy?12:4)
    }
    return
  }
  z.yaw=facing(z,p)
  if(z.kind==='exploder'&&d<2.18){
    z.fuse=type.wind;signal('hiss',z,{weapon:z.kind});return
  }
  const impaired=!!(z.cut&legs)
  if(leap&&!impaired&&!z.limp&&d>2.1&&d<6.55&&!z.cd){
    z.coil=.43;z.launch=clamp((d+.43)/.56,5,12.2)
    signal('snarl',z,{weapon:z.kind});return
  }
  if(d<reach&&z.cd<=0){
    z.wind=type.wind;z.action=type.wind*2;z.cd=heavy?1.98:leap?1.07:1.33
    signal('swing',z,{weapon:z.kind,period:z.action})
  }else if(d>reach*.79){
    const [x,y]=direction(z.yaw)
    const fast=!impaired&&(z.kind==='runner'||leap&&d<5||z.cut>0||heavy&&d<3.85)
    const speed=z.speed*(z.limp?.39:impaired?.48:z.cut?1.2:1)
    const old=z.cycle
    z.cycle=(z.cycle+dt*(speed/type.speed)**.65/(type.pace*(fast&&z.kind!=='runner'?.71:1)))%1
    animate(z,fast?'run':'walk',z.cycle)
    const gait=heavy?.8+.39*Math.abs(Math.cos(z.cycle*2*Math.PI)):z.kind==='walker'?1+.19*Math.sin(z.cycle*2*Math.PI):1
    z.mx=x*speed*gait;z.mz=y*speed*gait
    if(heavy&&(old>z.cycle||old<.5&&z.cycle>=.5))signal('stomp',z,{weapon:z.kind})
  }else{
    z.cycle=(z.cycle+dt*.53)%1;animate(z,'idle',z.cycle)
  }
}

export function volatile(game,z,dt){
  if(!z.fuse||z.lava||z.burst||z.fall)return
  z.fuse=Math.max(0,z.fuse-dt)
  if(z.fuse>0)return
  z.burst=true
  if(!z.dead)game.kill(z,false)
  z.age=0
  game.emit('blast',z,{y:z.y+.95,weapon:z.kind})
  const owner=game.players.find(p=>p.id===z.last)
  for(const q of [...game.players,...game.zombies]){
    const d=Math.hypot(q.x-z.x,q.z-z.z,q.y-z.y)
    if(!alive(q)||d>4.85)continue
    const power=1-d/5.3
    game.damage(q.kind&&owner?owner:z,q,Math.round((q.kind?132:z.damage)*power),26*power,facing(z,q),'blast')
  }
}
