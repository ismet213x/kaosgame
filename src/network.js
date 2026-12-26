import {Prediction} from './prediction.js'

// Keep remote actors one 20 Hz interval behind. Local input is never buffered here.
export class Network{
  constructor(receive){
    this.receive=receive
    this.snapshots=[]
    this.submit=frame=>this.send(frame)
  }
  accept(m,now=performance.now()){
    if(m.type==='lobby')this.me=m.id
    if(m.type==='start'||m.type==='state'){
      const start=m.type==='start'
      if(!start&&this.state&&m.state.tick<=this.state.tick)return
      if(start)this.prediction=new Prediction()
      const previous=start?null:this.state
      if(!previous||previous.wave!==m.state.wave||m.state.tick-previous.tick>9){
        this.snapshots.length=0
        this.cursor=m.state.tick
        this.sampleAt=now
      }
      if(this.snapshots.length===1)this.sampleAt=now
      this.snapshots.push(m.state)
      if(this.snapshots.length>5)this.snapshots.shift()
      this.state=m.state;this.at=now
      if(m.events)m.events=m.events.filter(e=>!this.prediction?.echoed(e))
      this.prediction?.reconcile(m.state,this.me)
    }
    this.receive(m)
  }
  command(cmd,arg,input){
    if(cmd==='buy')this.send({type:'cmd',cmd,arg})
    else this.prediction?.queue(cmd,arg,input)
  }
  advance(dt,input,events){
    this.prediction?.advance(dt,input,this.submit,events)
  }
  connect(request){
    this.close()
    const ws=this.ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/arena')
    ws.onopen=()=>this.send(request)
    ws.onmessage=e=>{
      if(this.ws!==ws)return
      this.accept(JSON.parse(e.data))
    }
    ws.onclose=()=>{if(ws===this.ws)this.receive({type:'disconnect'})}
  }
  send(data){if(this.ws?.readyState===1)this.ws.send(JSON.stringify(data))}
  close(){const ws=this.ws;this.ws=null;ws?.close();this.state=this.prediction=null;this.snapshots.length=0}
  sample(me,look,now=performance.now()){
    const b=this.state
    if(!b)return b
    const localPose=p=>{
      if(p.id!==me||!look)return p
      const local=this.prediction?.player?.id===me?this.prediction.pose():p
      return {...local,yaw:look.yaw,pitch:look.pitch}
    }
    const queue=this.snapshots
    if(queue.length<2)return {...b,players:b.players.map(localPose)}
    // Advance a monotonic playback clock through jitter and packet bursts.
    const elapsed=Math.max(0,now-this.sampleAt)*.06
    this.sampleAt=now
    this.cursor=Math.min(b.tick,Math.max(b.tick-6,this.cursor+elapsed))
    while(queue.length>2&&queue[1].tick<=this.cursor)queue.shift()
    const [a,next]=queue
    const t=Math.max(0,Math.min(1,(this.cursor-a.tick)/(next.tick-a.tick)))
    // Health, deaths, equipment and aura flags must match events delivered now.
    // Only interpolate continuous poses from the delayed pair.
    const mix=key=>b[key].map(current=>{
      if(current.id===me)return localPose(current)
      const p=b===next?current:next[key].find(v=>v.id===current.id)
      const q=a[key].find(v=>v.id===current.id)
      if(!q||!p||current.dead!==q.dead||current.dead!==p.dead)return current
      const angle=p.yaw-q.yaw
      const pose={...current,x:q.x+(p.x-q.x)*t,y:q.y+(p.y-q.y)*t,z:q.z+(p.z-q.z)*t,
        yaw:p.kind?q.yaw+Math.atan2(Math.sin(angle),Math.cos(angle))*t:q.yaw+angle*t}
      if(p.kind&&p.motion===q.motion&&p.motion===current.motion){
        const delta=p.phase-q.phase
        pose.phase=q.phase+(delta<-.5?delta+1:delta)*t
        if(pose.phase>1)pose.phase-=1
      }
      if(!p.kind&&current.weapon===p.weapon&&current.diving===p.diving)for(const key of ['pitch','duck','eye','stride','land','diveTime','recover','kicking','inspect','reload','cd']){
        const delta=p[key]-q[key]
        if(p!==current&&Math.abs(current[key]-p[key])>.11)continue
        if(['stride','pitch','duck','eye'].includes(key)||Math.abs(delta)<=.11&&(key==='diveTime'||delta<=0))
          pose[key]=q[key]+delta*t
      }
      return pose
    })
    return {...b,players:mix('players'),zombies:mix('zombies')}
  }
}
