import {PlayerActions,sanitize} from './player-actions.js'
import {STEP,integrate} from './physics.js'
import {resolveFlight} from './locomotion.js'

// One entry per simulated 60 Hz input. Never replay a ray, a hit or a purchase.
// Position error is smoothed in presentation space, never fed back into physics.
const historyLimit=120
export class Prediction extends PlayerActions{
  constructor(){
    super()
    this.inputs={}
    this.events=[]
    this.seq=0
    this.colliders=[]
    this.history=[]
    this.pending=[]
    this.echoes=[]
    this.acc=0
    this.dx=this.dy=this.dz=0
  }
  targets(){return []}
  resolveShot(){} // The host supplies tracers, damage and hit markers.
  queue(cmd,arg,input){
    if(this.pending.length<6)this.pending.push({cmd,arg,input})
  }
  moveAndCollide(p){
    // Reuse broad-phase results from the latest snapshot. Only nearby bodies need
    // disposable physics proxies: never push a remote actor in the render buffer.
    const bodies=this.colliders
    bodies.length=1;bodies[0]=p
    for(const q of this.neighbors){
      const reach=p.radius+q.radius+.7
      if(Math.abs(p.x-q.x)>reach||Math.abs(p.z-q.z)>reach)continue
      bodies.push({x:q.x,y:q.y,z:q.z,radius:q.radius,mass:q.mass,height:q.height,
        vx:0,vz:0,mx:0,mz:0})
    }
    integrate(bodies,STEP)
  }
  tick(frame){
    const p=this.player
    this.events.length=0
    if(p.dead||!['fight','break'].includes(this.phase))return
    if(p.fall){integrate(this.players,STEP);return}
    this.applyFrame(p,frame)
    p.cd=Math.max(0,p.cd-STEP)
    p.mx=p.mz=0
    this.move(p,STEP)
    if(p.pending&&(p.pending.delay-=STEP)<=0)p.pending=null
    this.moveAndCollide(p)
    resolveFlight(this,p)
  }
  reconcile(state,me){
    const authoritative=state.players.find(p=>p.id===me)
    if(!authoritative)return
    const old=this.player
    const reset=!old||old.id!==me||state.wave!==this.wave||state.phase!==this.phase||
      authoritative.dead||authoritative.fall||old.dead
    this.wave=state.wave;this.phase=state.phase;this.vs=state.mode==='vs'
    this.player={...authoritative,pending:authoritative.pending?{...authoritative.pending}:null}
    this.players=[this.player]
    this.neighbors=[...state.players,...state.zombies].filter(q=>q.id!==me&&!q.dead&&!q.fall)
    this.inputs[me]=sanitize(authoritative)
    if(reset){
      this.history.length=this.pending.length=this.echoes.length=0
      this.acc=this.dx=this.dy=this.dz=0
      return
    }
    const ack=authoritative.ack||0
    while(this.history.length&&this.history[0].seq<=ack)this.history.shift()
    for(const frame of this.history)this.tick(frame)
    const p=this.player
    this.dx+=old.x-p.x;this.dy+=old.y-p.y;this.dz+=old.z-p.z
    if(Math.hypot(this.dx,this.dy,this.dz)>1.6||p.fall!==old.fall)this.dx=this.dy=this.dz=0
  }
  advance(dt,input,send,buffer){
    if(!this.player)return
    this.acc+=Math.min(.1,Math.max(0,dt))
    while(this.acc>=STEP){
      this.acc-=STEP
      const frame={type:'frame',seq:++this.seq,wave:this.wave,input}
      if(this.pending.length)frame.actions=this.pending.splice(0)
      send(frame)
      if(this.history.length===historyLimit)this.history.shift()
      this.history.push(frame)
      this.tick(frame)
      for(const e of this.events){
        this.echoes.push(e)
        buffer.push(e)
      }
      while(this.echoes.length&&this.echoes[0].seq<this.seq-historyLimit)this.echoes.shift()
    }
    const decay=Math.exp(-dt*19)
    this.dx*=decay;this.dy*=decay;this.dz*=decay
  }
  echoed(e){
    if(!this.player||e.id!==this.player.id||e.seq==null)return false
    const i=this.echoes.findIndex(a=>a.type===e.type&&a.weapon===e.weapon&&Math.abs(a.seq-e.seq)<=3)
    if(i===-1)return false
    this.echoes.splice(i,1)
    return true
  }
  pose(){
    const p=this.player
    return {...p,x:p.x+this.dx,y:p.y+this.dy,z:p.z+this.dz}
  }
}
