import {COLLAPSE, CORPSE_HOLD, SINK, RADIUS, STEP, LAVA, PITCH_LIMIT, body, distance, direction, facing, impulse, integrate, raycast, clamp} from './physics.js'
import {weapons, equip, purchase, kick, versusGear} from './weapons.js'
import {multiplier,separate} from './hitboxes.js'
import {spawn, pursue, volatile} from './zombies.js'
import {INSPECT,kicks,resetMotion,jump,launch,locomotion,resolveFlight} from './locomotion.js'

const alive=p=>!p.dead&&!p.fall
export const characters=['kor','ada','pars']
export function sanitize(input={}){
  const num=(v,b=1)=>Number.isFinite(v)?clamp(v,-b,b):0
  return {x:num(input.x),z:num(input.z),yaw:Number.isFinite(input.yaw)?input.yaw:0,pitch:num(input.pitch,PITCH_LIMIT),
    fire:!!input.fire,alt:!!input.alt,sprint:!!input.sprint,crouch:!!input.crouch}
}
export class Match{
  constructor(roster,mode='coop'){
    this.mode=mode;this.vs=mode==='vs';this.score=[0,0]
    this.tick=0;this.seq=0;this.wave=0;this.events=[];this.inputs={};this.zombies=[]
    this.players=roster.map(({id,team=0,character})=>({id,team,character,kills:0,cash:0,weapon:'fists',melee:'fists',ammo:0}))
    this.begin()
  }
  emit=(type,a,data={})=>{this.events.push({type,id:a?.id,x:a?.x,z:a?.z,...data})}
  begin(){
    this.wave++;this.phase='fight';this.time=0
    // Bodies finish their full rest and cleanup even when the next wave starts.
    this.zombies=this.zombies.filter(z=>z.dead)
    this.result=null
    for(const p of this.players){
      const team=this.vs?this.players.filter(a=>a.team===p.team):this.players
      const index=team.indexOf(p)-(team.length-1)/2
      const side=p.team===0?1:-1
      const look=this.inputs[p.id]??{yaw:this.vs&&side<0?Math.PI:0,pitch:0}
      Object.assign(p,body(p.id,index*1.9,this.vs?side*5:1.5),{
        yaw:look.yaw,pitch:look.pitch,heat:0,recoil:0,block:0,shieldCD:0,kickCD:0,
        shield:this.vs&&this.wave>=2,aim:false,reload:0,locked:false,lava:false,last:null,pending:null,combo:-1
      })
      resetMotion(p)
      this.inputs[p.id]=sanitize({yaw:p.yaw,pitch:p.pitch})
      if(this.vs){
        p.ranged=null;p.ammo=0
        for(const id of versusGear[this.wave-1])equip(p,id)
      } else if(p.ranged)p.ammo=weapons[p.ranged].mag
    }
    this.remaining=this.vs?0:Math.ceil((4+Math.floor((this.wave-1)*.62))*(1+(this.players.length-1)*.56))
    this.total=this.remaining
    this.spawnMore()
    this.emit('wave',null,{wave:this.wave})
  }
  spawnMore(){
    const limit=12+Math.min(12,this.wave)+this.players.length*2
    let count=this.zombies.filter(alive).length
    while(this.remaining>0&&count<limit){
      const z=spawn('z'+(++this.seq),this.wave,this.total-this.remaining,this.total,this.players)
      z.yaw=facing(z,this.players[0])
      this.zombies.push(z);this.remaining--;count++
    }
  }
  input(id,data){if(this.inputs[id])this.inputs[id]=sanitize(data)}
  command(id,cmd,arg){
    const p=this.players.find(a=>a.id===id)
    if(!p||!alive(p))return false
    p.yaw=this.inputs[id].yaw;p.pitch=this.inputs[id].pitch
    if(cmd==='buy'){
      const bought=!this.vs&&this.phase==='break'&&purchase(p,arg)
      if(bought)p.inspect=0
      return bought
    }
    if(this.phase!=='fight'&&this.phase!=='break')return false
    if(p.diving||p.recover)return false
    const i=this.inputs[id]
    if(cmd==='jump')return jump(p,i)
    if(cmd==='inspect'&&!p.block&&!p.cd&&!p.reload&&!i.alt&&!i.fire){
      p.inspect=INSPECT
      return true
    }
    if(['reload','fire','swap','kick'].includes(cmd))p.inspect=0
    if(cmd==='swap'&&p.ranged&&p.cd<=0&&p.block<=0){
      p.weapon=p.weapon===p.ranged?p.melee:p.ranged
      p.reload=p.recoil=p.heat=0;p.aim=false;this.emit('swap',p)
      return true
    }
    const emptyClick=cmd==='fire'&&weapons[p.weapon].mag&&p.ammo===0&&!p.block
    if((cmd==='reload'||emptyClick)&&!p.kicking)return this.reload(p)
    if(this.phase!=='fight')return false
    if(cmd==='kick'&&p.kickCD<=0&&p.cd<=0&&p.block<=0){
      if(p.air&&i.sprint){
        launch(p);this.emit('swing',p,{weapon:'dropkick',period:.55});return true
      }
      const style=kicks[p.character]||kicks.kor
      p.kickCD=kick.period;p.cd=p.kicking=style.duration;p.reload=0;p.aim=false
      this.windup(p,'kick',style.duration);p.pending.delay=style.duration*style.contact
      return true
    }
    if(cmd==='fire'&&p.cd<=0&&p.reload<=0&&p.block<=0)this.attack(p)
  }
  reload(p){
    const w=weapons[p.weapon]
    if(!w.mag||p.reload>0||p.ammo===w.mag)return false
    p.reload=w.reload;p.aim=false;this.emit('reload',p,{period:w.reload,weapon:p.weapon})
    return true
  }
  targets(p){return (this.vs?this.players.filter(q=>q.team!==p.team):this.zombies).filter(alive)}
  attack(p){
    const w=weapons[p.weapon]
    if(w.mag&&!p.ammo)return
    p.cd=w.period
    if(p.weapon==='fists')p.combo*=-1
    if(!w.mag)return this.windup(p,p.weapon,w.period)
    p.ammo--
    const spread=w.spread*(p.aim?(w.pellets>1?.76:.18):1)*(1+p.heat*.09)*(1-.3*p.duck)
    const range=w.range*(p.aim?1.55:1)
    this.emit('shoot',p,{weapon:p.weapon,period:w.period})
    for(let i=0;i<w.pellets;i++){
      const yaw=p.yaw+(Math.random()-.5)*spread*2
      const {victim,headshot,zone,point,surface}=raycast(p,this.targets(p),yaw,
        clamp(p.pitch+p.recoil+(Math.random()-.5)*spread*2,-PITCH_LIMIT,PITCH_LIMIT),range)
      this.emit('trace',p,{point,surface,weapon:p.weapon})
      if(victim)this.damage(p,victim,Math.round(w.damage*(headshot&&!victim.kind?1.6:1)),w.push,yaw,p.weapon,zone,point)
    }
    p.heat=Math.min(9,p.heat+1)
    p.recoil=Math.min(.25,p.recoil+w.kick*.016*(1+p.heat*.2)*(p.aim?.61:1)*(1-.32*p.duck))
  }
  windup(p,id,period){
    this.emit('swing',p,{weapon:id,period})
    // Resolve contact at the extension keyframe so a guard or dodge can intercept a swing.
    p.pending={id,delay:period*(id==='kick'?.39:.37)}
  }
  strike(p,id){
    const w=id==='kick'?kick:weapons[id]
    let max=id==='sledge'||id==='katana'?4:id==='bat'?2:1
    for(const q of this.targets(p).sort((a,b)=>distance(a,p)-distance(b,p))){
      const d=distance(p,q)
      if(d>w.range+q.radius*.4||Math.cos(facing(p,q)-p.yaw)<Math.cos(w.arc)||Math.abs(p.pitch)>1.19)continue
      const hit=q.kind&&id!=='kick'?raycast(p,[q],p.yaw,p.pitch,w.range+.35):null
      this.damage(p,q,w.damage,w.push,p.yaw,id,hit?.victim?hit.zone:'torso',hit?.victim?hit.point:null)
      if(--max===0)break
    }
  }
  damage(a,q,amount,push,angle=facing(a,q),weapon=a.weapon||a.kind,zone='torso',point=null){
    if(!alive(q))return
    if(q.block>0&&Math.cos(facing(q,a)-q.yaw)>.42){
      impulse(q,angle,push*.15)
      this.emit('clang',q);return
    }
    const kind=q.kind
    if(kind)amount=Math.round(amount*multiplier(zone,weapon))
    q.hp=Math.max(0,q.hp-amount);q.hit=.25;q.last=a.id
    q.hitYaw=angle;q.zone=zone;q.hitForce=push/(q.mass||1)
    let sever=false
    if(kind){
      if(zone.startsWith('leg')){q.limp=.98;q.lame=zone[3]}
      sever=separate(q,zone,weapon)
      q.poise+=q.hitForce
      const resist=kind==='brute'&&push<10&&q.poise<6
      if(resist)q.hitForce*=.43
      else{
        q.poise=0
        q.stun=Math.max(q.stun,clamp(.067+q.hitForce*.024,.08,.67))
        q.mx=q.mz=q.wind=q.action=q.coil=0
      }
      if(q.pounce&&push>=10)q.launch=0
    }
    impulse(q,angle,q.hitForce,kind?42:weapon==='dropkick'?32:23)
    if(!q.hp&&kind&&weapon==='dropkick'){q.air=true;q.vy=3.1;q.launched=true}
    const contact=point||{x:q.x,y:q.y+(q.scale||1)*1.07,z:q.z}
    const payload={by:a.id,amount,weapon,angle,force:q.hitForce,point:contact,kind,zone,fatal:!q.hp,sever}
    this.emit('hit',q,payload)
    if(sever)this.emit('sever',q,payload)
    if(!q.hp)this.kill(q,false)
  }
  kill(q,lava){
    if(q.dead)return
    q.mx=q.mz=0;q.dead=true;q.lava=lava;q.age=0;q.hp=0;q.block=0;q.aim=false
    if(lava){q.y=LAVA;q.fuse=0}
    else if(q.kind==='exploder'&&!q.burst){
      q.fuse=Math.min(q.fuse||1,.31)
      this.emit('hiss',q,{weapon:q.kind})
    }
    const p=this.players.find(a=>a.id===q.last)
    if(p){
      p.kills++
      if(q.kind)p.cash+=q.value+Math.min(22,Math.floor(p.kills/9))
    }
    this.emit(lava?'lava':'death',q,{by:p?.id})
  }
  move(p,dt){
    const i=this.inputs[p.id],w=weapons[p.weapon]
    p.yaw=i.yaw;p.pitch=i.pitch
    if(p.reload>0){
      p.reload=Math.max(0,p.reload-dt)
      if(!p.reload)p.ammo=w.mag
    }
    for(const t of ['kickCD','shieldCD','block'])p[t]=Math.max(0,p[t]-dt)
    if(!i.alt){p.block=0;p.locked=false}
    if(i.alt&&p.shield&&!w.mag&&!p.locked&&p.shieldCD<=0&&p.cd<=0&&!p.diving&&!p.recover){
      p.block=1.48;p.shieldCD=3.28;p.locked=true;this.emit('block',p)
    }
    p.aim=!!(w.mag&&i.alt&&!p.reload&&!p.kicking&&!p.diving&&!p.recover)
    p.heat=Math.max(0,p.heat-dt*2.8);p.recoil*=Math.exp(-dt*6)
    const stride=Math.floor(p.stride/(Math.PI*2))
    locomotion(p,i,dt)
    if(Math.floor(p.stride/(Math.PI*2))!==stride)this.emit('foot',p,{sprint:p.sprinting,duck:p.duck})
    if(i.fire&&!p.diving&&!p.recover&&this.phase==='fight'&&p.cd<=0&&!p.reload&&!p.block)this.attack(p)
  }
  finishRound(){
    this.phase='round';this.time=4
    const winner=this.players.find(alive)?.team
    this.result=winner??-1
    if(winner!=null)this.score[winner]++
    this.emit('round')
  }
  step(dt=STEP){
    if(this.phase==='over')return
    this.tick++
    if(this.phase!=='fight'){
      this.time-=dt
      if(this.time<=.00001){
        if(this.phase==='ending'||(this.vs&&this.wave===9)){
          this.phase='over'
          if(this.vs)this.result=this.score[0]===this.score[1]?-1:Number(this.score[1]>this.score[0])
          return
        }
        this.begin()
      }
    }
    const list=[...this.players,...this.zombies]
    for(const p of list){
      if(p.kind==='exploder')volatile(this,p,dt)
      if(p.dead){
        if(p.fuse)continue
        if(p.air&&!p.lava){p.y=Math.max(0,p.y+(p.vy-=dt*18)*dt);if(!p.y)p.air=false}
        p.age+=dt;p.hit=Math.max(0,p.hit-dt)
        if(p.kind&&!p.lava&&p.age<COLLAPSE){
          // Keep the killing blow's momentum, with sliding friction and no live collider.
          const decay=Math.exp(-(p.launched?5:10)*dt)
          const drift=p.launched?.91:.49
          p.x+=p.vx*dt*drift;p.z+=p.vz*dt*drift;p.vx*=decay;p.vz*=decay
          const ratio=Math.min(1,(RADIUS-.12)/(Math.hypot(p.x,p.z)||1))
          p.x*=ratio;p.z*=ratio
        }
        continue
      }
      for(const t of ['hit','stun','cd'])p[t]=Math.max(0,p[t]-dt)
      p.mx=p.mz=0
    }
    if(this.phase==='fight'||this.phase==='break'){
      for(const p of this.players)if(alive(p))this.move(p,dt)
      for(const p of this.players){
        if(!alive(p)||!p.pending)continue
        p.pending.delay-=dt
        if(p.pending.delay<=0){
          if(this.phase==='fight')this.strike(p,p.pending.id)
          p.pending=null
        }
      }
      const living=this.players.filter(alive)
      for(const z of this.zombies)if(alive(z))pursue(z,living,dt,(a,p)=>this.damage(a,p,a.damage,a.kind==='brute'?12:4),this.emit)
    }
    integrate(list,dt)
    for(const p of this.players)resolveFlight(this,p)
    for(const p of list)if(!p.dead&&p.y<=LAVA)this.kill(p,true)
    this.zombies=this.zombies.filter(z=>!z.dead||z.age<(z.burst?.46:z.lava?3.5:COLLAPSE+CORPSE_HOLD+SINK))
    if(this.phase!=='fight')return
    this.spawnMore()
    if(this.vs){
      if(!this.players.some(p=>p.fall&&!p.dead)&&[0,1].some(t=>!this.players.some(p=>p.team===t&&alive(p))))this.finishRound()
    } else if(this.players.every(p=>p.dead)){
      this.phase='ending';this.result=false;this.time=3.6
    } else if(!this.remaining&&!this.zombies.some(z=>!z.dead||z.fuse)&&this.players.some(alive)){
      for(const p of this.players){
        p.cash+=80+this.wave*12
        if(p.dead){Object.assign(p,body(p.id,0,0),{reload:0,lava:false,pending:null,last:null});resetMotion(p)}
      }
      if(this.wave===50){this.phase='ending';this.result=true;this.time=3.6}
      else{this.phase='break';this.time=10;this.emit('clear')}
    }
  }
  snapshot(){
    return {mode:this.mode,phase:this.phase,wave:this.wave,score:this.score,time:this.time,result:this.result,
      tick:this.tick,players:this.players,zombies:this.zombies,left:this.remaining+this.zombies.filter(p=>!p.dead).length}
  }
}
