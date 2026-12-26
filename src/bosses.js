// Server and solo share this encounter state. No client timers resolve damage.
import {body,clamp,direction,distance,facing,RADIUS} from './physics.js'
import {capsule,joints} from './hitboxes.js'

export const DEATH=3.1
export const bosses={
  butcher:{name:'Kasap Komutan',color:0xff7835,scale:1.51,mass:8,hp:1160,speed:1.85,damage:23,
    pace:1.27,range:3.12,ability:6,haste:.10,power:.15,radius:15,voice:49,attack:1.42,special:1.56,wind:.56},
  phantom:{name:'Gölge Suikastçı',color:0xb58aff,scale:1.025,mass:4.5,hp:2220,speed:8.8,damage:12,
    pace:.68,range:2.21,ability:4.2,haste:.14,power:.18,radius:16,voice:155,attack:1.34,special:1.04,wind:.278},
  plague:{name:'Veba Çağıran',color:0xb4f538,scale:1.26,mass:6,hp:3420,speed:1.61,damage:18,
    pace:1.31,range:11.5,ability:6.7,haste:.18,power:.22,radius:17,voice:72,attack:1.61,special:1.97,wind:.56},
  juggernaut:{name:'Demir Kıran',color:0xffb441,scale:1.87,mass:15,hp:6160,speed:1.43,damage:44,
    pace:1.63,range:3.47,ability:6.4,haste:.21,power:.26,radius:18,voice:33,attack:1.89,special:2.27,wind:.56},
  overlord:{name:'Kaos Lordu',color:0xff324b,scale:1.33,mass:9,hp:8800,speed:2.75,damage:31,
    pace:1.08,range:3.08,ability:4.9,haste:.25,power:.30,radius:20,voice:61,attack:1.12,special:1.64,wind:.56}
}
const order=Object.keys(bosses)
// No per-player bookkeeping travels in the replicated field data.
const crossed=new WeakMap()
export const bossAt=wave=>wave>0&&wave%10===0?order[(wave/10-1)%order.length]:null
const squads=[
  ['walker','runner','walker','runner','leaper','walker'],
  ['runner','walker','leaper','walker','runner','riot','spitter','crusher'],
  ['walker','riot','runner','walker','riot','runner','spitter','leaper','crusher'],
  ['riot','walker','runner','exploder','walker','runner','riot','crusher','spitter','brute'],
  ['brute','walker','runner','riot','leaper','walker','spitter','runner','crusher','exploder','riot','leaper']
]
export function beginEncounter(game,kind,spawn){
  const cfg=bosses[kind],team=game.players.length,cycle=Math.floor((game.wave-1)/50)
  const level=order.indexOf(kind)
  const z=body('z'+(++game.seq),0,-7.9,.414*cfg.scale)
  const hp=Math.round(cfg.hp*(1+.58*(team-1))*(1+.6*cycle))
  Object.assign(z,{kind,boss:true,hp,maxHp:hp,height:cfg.scale*1.75,scale:cfg.scale,mass:cfg.mass,
    yaw:Math.PI,cycle:0,speed:cfg.speed*(1+.36*cycle/(cycle+3)),damage:Math.round(cfg.damage*(1+.17*cycle)),
    value:205+level*251+cycle*250,cd:0,skill:0,chant:10,phase:0,cut:0,fields:[],side:1})
  game.zombies.push(z)
  start(game,z,'taunt',2.48)
  const squad=squads[level]
  const count=squad.length+2*(team-1)
  for(let i=0;i<count;i++){
    const m=spawn('z'+(++game.seq),game.wave,i,count,game.players,squad[i%squad.length])
    const angle=(i%2?1:-1)*(.215+Math.floor(i/2)*.184)
    m.x=Math.sin(angle)*10.1;m.z=-Math.cos(angle)*10.1
    m.yaw=facing(m,game.players[0]);m.stun=1.28
    game.zombies.push(m)
  }
  aura(game,z)
}
export function aura(game,boss){
  const cfg=bosses[boss.kind]
  for(const z of game.zombies){
    if(z.boss)continue
    const inRange=!boss.dead&&!z.dead&&!z.fall&&distance(z,boss)<=cfg.radius
    if(inRange===!!z.buff)continue
    if(inRange){
      z.buff=boss.kind
      z.baseSpeed=z.speed;z.baseDamage=z.damage
      z.speed*=1+cfg.haste;z.damage*=1+cfg.power
    }else{
      z.speed=z.baseSpeed;z.damage=z.baseDamage
      z.buff=null
    }
  }
}
function event(game,z,type,data={}){
  game.emit(type,z,{weapon:z.kind,...data})
}
function start(game,z,motion,duration,target){
  z.motion=motion;z.span=duration;z.elapsed=z.phase=0
  z.mx=z.mz=0
  if(target){
    z.yaw=facing(z,target)
    z.tx=target.x;z.tz=target.z
    z.side*=-1
  }
  event(game,z,motion==='taunt'?'challenge':'windup',{move:motion})
}
function hit(game,z,p,factor,push,tag,origin=z){
  if(!z.dead&&!p.dead&&!p.fall)game.damage(z,p,Math.round(z.damage*factor),push,facing(origin,p),tag)
}
function area(z,type,x,d,radius,life,delay=0){
  if(Math.hypot(x,d)>RADIUS)return
  z.fields.push({type,x,z:d,radius,life,age:-delay,next:0})
}
function fire(game,z){
  const bones=joints(z)
  for(const id of [6,9]){
    const o=bones[id]
    const t=Math.max(.29,Math.hypot(z.tx-o.x,z.tz-o.z)/11.8)
    z.fields.push({type:'bolt',age:0,life:t+.22,x:o.x,y:o.y,z:o.z,
      vx:(z.tx+(id===6?.19:-.19)-o.x)/t,vy:(.88-o.y)/t,vz:(z.tz-o.z)/t})
  }
  event(game,z,'volley')
}
function fly(game,z,b,players,dt){
  const length=dt*Math.hypot(b.vx,b.vy,b.vz)
  if(length<=0)return
  const d={x:b.vx*dt/length,y:b.vy*dt/length,z:b.vz*dt/length}
  let nearest=length,victim=null
  for(const p of players){
    if(p.dead||p.fall)continue
    const lo={x:p.x,y:p.y+p.radius,z:p.z},hi={...lo,y:p.y+p.height-p.radius}
    const r=p.radius+.155
    const inside=distance(b,p)**2+(b.y-clamp(b.y,lo.y,hi.y))**2<=r*r
    const t=inside?0:capsule(b,d,lo,hi,r)
    if(t<=nearest){nearest=t;victim=p}
  }
  b.x+=nearest*d.x;b.y+=nearest*d.y;b.z+=nearest*d.z
  if(victim||b.y<.12||Math.hypot(b.x,b.z)>RADIUS){
    if(victim)hit(game,z,victim,.54,5,'firebolt')
    event(game,z,'detonate',{x:b.x,y:b.y,z:b.z})
    b.age=b.life
  }
}
function fields(game,z,players,dt){
  for(let i=z.fields.length-1;i>=0;i--){
    const f=z.fields[i]
    f.age+=dt
    if(f.age<0)continue
    if(f.type==='bolt')fly(game,z,f,players,dt)
    else if(f.type==='wave'){
      const r=f.age*f.radius/f.life
      let passed=crossed.get(f)
      if(!passed){passed=new Set();crossed.set(f,passed)}
      for(const p of players){
        if(passed.has(p.id)||distance(f,p)>r)continue
        // A successful jump also consumes this crossing.
        passed.add(p.id)
        if(p.y<.28)hit(game,z,p,.49,12,'quake',f)
      }
    }else if(f.age>=f.next&&f.age<f.life){
      const gas=f.type==='gas'
      if(!gas)event(game,z,'eruption',{x:f.x,z:f.z,y:.05})
      for(const p of players)if(distance(f,p)<f.radius+p.radius*.4&&(gas||p.y<1.32))
        hit(game,z,p,gas?.32:1,gas?0:6,gas?'gas':'geyser',f)
      f.next+=gas?.52:f.life
    }
    if(f.age>=f.life)z.fields.splice(i,1)
  }
}
function slam(game,z){
  if(z.kind==='butcher'){
    // The blade corner contacts the grate just left of the centre line.
    const [x,d]=direction(z.yaw)
    event(game,z,'slam',{x:z.x+x*1.41+d*.13,y:.044,z:z.z+d*1.41-x*.13})
    return
  }
  const hands=joints(z)
  event(game,z,'slam',{x:(hands[6].x+hands[9].x)*.5,z:(hands[6].z+hands[9].z)*.5,y:.045})
}
function strike(game,z,players,special){
  const cfg=bosses[z.kind]
  const [dx,dz]=direction(z.yaw)
  if(z.kind==='plague'){
    if(special){
      for(let i=-2;i<=2;i++)area(z,'geyser',z.tx+dz*1.62*i,z.tz-dx*1.62*i,1.09,.66,.52+.109*Math.abs(i))
    }else area(z,'gas',z.tx,z.tz,2.44,3.15,.45)
    event(game,z,'miasma')
    return
  }
  if(z.kind==='overlord'&&special){fire(game,z);return}
  const heavy=z.kind==='juggernaut'
  if(heavy){
    slam(game,z)
    if(special){
      area(z,'wave',z.x,z.z,12.6,1.32)
      area(z,'wave',z.x,z.z,10,1.06,.81)
      return
    }
  }else event(game,z,'cleave')
  for(const p of players){
    const d=distance(z,p)
    const dot=Math.cos(facing(z,p)-z.yaw)
    if(d<=cfg.range+p.radius*.48&&(heavy||dot>(z.kind==='butcher'?-.24:.1))){
      hit(game,z,p,1,heavy?21:z.kind==='phantom'?(z.phase>.7?7:.73):11,'bossMelee')
    }
  }
}
function moveAction(game,z,players,dt){
  const cfg=bosses[z.kind],before=z.phase
  z.elapsed+=dt
  const u=z.phase=Math.min(1,z.elapsed/z.span)
  const cross=at=>before<at&&u>=at
  const special=z.motion==='special'
  if(z.motion==='taunt'){
    const t={butcher:.337,phantom:.396,plague:.32,juggernaut:.755,overlord:.624}[z.kind]
    if(cross(t)){
      event(game,z,'surge')
      if(z.kind==='juggernaut'||z.kind==='butcher')slam(game,z)
    }
  }else if(special&&(z.kind==='butcher'||z.kind==='phantom')){
    const dash=z.kind==='phantom'
    if(cross(.37))event(game,z,'rush')
    if(u>.37&&u<=.79&&!z.connected){
      const [x,d]=direction(z.yaw)
      const lateral=dash?z.side*10.25:0,forward=dash?9.4:14.25
      z.mx=x*forward+d*lateral;z.mz=d*forward-x*lateral
      if(!dash)for(const p of players){
        if(distance(z,p)<z.radius+p.radius+.42&&!p.dead){
          hit(game,z,p,1.08,18,'rush');z.connected=true;z.mx=z.mz=0
        }
      }
    }
  }else if(z.kind==='phantom'){
    if(u>.17&&u<.79){
      const [x,y]=direction(z.yaw)
      z.mx=x*.94;z.mz=y*.94
    }
    if(cross(.278)||cross(.529)||cross(.787))strike(game,z,players,false)
  }else if(cross(cfg.wind))strike(game,z,players,special)
  if(u>=1){
    z.span=0
    z.cd=z.motion==='taunt'?.22:z.kind==='phantom'&&special?.065:.64
    if(special)z.skill=cfg.ability
  }
}
export function advanceBoss(game,z,players,dt){
  if(z.dead||z.fall||!players.length)return
  fields(game,z,players,dt)
  z.mx=z.mz=0
  z.skill=Math.max(0,z.skill-dt)
  if(z.motion!=='taunt')z.chant-=dt
  if(z.span){moveAction(game,z,players,dt);return}
  const p=players.reduce((a,b)=>distance(z,b)<distance(z,a)?b:a)
  const cfg=bosses[z.kind],d=distance(z,p)
  z.yaw=facing(z,p)
  const phantom=z.kind==='phantom',mage=z.kind==='plague'
  if(!z.cd){
    if(z.chant<=0&&!z.skill){
      z.chant=8
      start(game,z,'taunt',1.69,p)
      return
    }
    const ready=!z.skill&&(mage||z.kind==='overlord'||z.kind==='juggernaut'&&d<10||d>cfg.range*.91&&d<11)
    if(ready||d<cfg.range){
      z.connected=false
      start(game,z,ready?'special':'attack',ready?cfg.special:cfg.attack,p)
      return
    }
  }
  const retreat=mage&&d<4&&Math.hypot(z.x,z.z)<11
  const speed=retreat?-z.speed*.61:d>(mage?8:cfg.range*.74)?z.speed:0
  const [x,y]=direction(z.yaw)
  z.mx=x*speed;z.mz=y*speed
  const old=z.cycle,run=phantom&&!!speed
  z.cycle=(z.cycle+dt/(speed?run?.39*cfg.speed/z.speed:cfg.pace:2.13))%1
  z.motion=speed?run?'run':'walk':'idle';z.phase=z.cycle
  if(z.kind==='juggernaut'&&speed&&(old>z.cycle||old<.5&&z.cycle>=.5))event(game,z,'stomp')
}
export function defeat(game,z){
  z.fields.length=0;z.hit=0;z.span=0
  z.phase=0;z.motion='collapse';z.vx=z.vz=0
  aura(game,z)
  event(game,z,'vanquished')
}
export function lastBreath(game,z,dt){
  z.age+=dt;z.phase=Math.min(.99999,z.age/DEATH)
  if(z.age-dt<DEATH*.88&&z.age>=DEATH*.88)event(game,z,'shatter')
}
