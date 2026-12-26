// Shared action rules for authoritative and local fixed ticks. Only Match resolves impacts.
import {clamp,PITCH_LIMIT} from './physics.js'
import {weapons,purchase,kick} from './weapons.js'
import {jump,launch,locomotion,kicks,INSPECT} from './locomotion.js'

const alive=p=>!p.dead&&!p.fall
export function sanitize(input={}){
  const num=(v,b=1)=>Number.isFinite(v)?clamp(v,-b,b):0
  return {x:num(input.x),z:num(input.z),yaw:Number.isFinite(input.yaw)?input.yaw:0,pitch:num(input.pitch,PITCH_LIMIT),
    fire:!!input.fire,alt:!!input.alt,sprint:!!input.sprint,crouch:!!input.crouch}
}
export class PlayerActions{
  emit=(type,a,data={})=>{this.events.push({type,id:a?.id,x:a?.x,z:a?.z,seq:a?.ack,...data})}
  input(id,data){if(this.inputs[id])this.inputs[id]=sanitize(data)}
  applyFrame(p,frame){
    p.ack=frame.seq
    // Key-up can arrive between a jump/kick or click and the next simulation tick.
    for(const action of frame.actions||[]){
      this.input(p.id,action.input||frame.input)
      this.command(p.id,action.cmd,action.arg)
    }
    this.input(p.id,frame.input)
  }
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
  attack(p){
    const w=weapons[p.weapon]
    if(w.mag&&!p.ammo)return
    p.cd=w.period
    if(p.weapon==='fists')p.combo*=-1
    if(!w.mag)return this.windup(p,p.weapon,w.period)
    p.ammo--
    this.emit('shoot',p,{weapon:p.weapon,period:w.period})
    this.resolveShot(p,w)
    p.heat=Math.min(9,p.heat+1)
    p.recoil=Math.min(.25,p.recoil+w.kick*.016*(1+p.heat*.2)*(p.aim?.61:1)*(1-.32*p.duck))
  }
  windup(p,id,period){
    this.emit('swing',p,{weapon:id,period})
    // Resolve contact at the extension keyframe so a guard or dodge can intercept a swing.
    p.pending={id,delay:period*(id==='kick'?.39:.37)}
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
}
