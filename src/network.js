// Server snapshots arrive at 20 Hz. Buffer one interval to interpolate remote poses.
export class Network{
  constructor(receive){this.receive=receive}
  connect(request){
    this.close()
    const ws=this.ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/arena')
    ws.onopen=()=>this.send(request)
    ws.onmessage=e=>{
      if(this.ws!==ws)return
      const m=JSON.parse(e.data)
      if(m.type==='state'||m.type==='start'){
        this.prev=m.type==='start'?null:this.state
        this.state=m.state;this.at=performance.now()
      }
      this.receive(m)
    }
    ws.onclose=()=>{if(ws===this.ws)this.receive({type:'disconnect'})}
  }
  send(data){if(this.ws?.readyState===1)this.ws.send(JSON.stringify(data))}
  close(){const ws=this.ws;this.ws=null;ws?.close();this.prev=this.state=null}
  sample(me,look){
    // Never write prediction back into the buffered server snapshots.
    const localPose=p=>p.id===me&&look?{...p,yaw:look.yaw,pitch:look.pitch}:p
    const a=this.prev,b=this.state
    if(!b)return b
    if(!a||a.wave!==b.wave)return {...b,players:b.players.map(localPose)}
    const t=Math.min(1,(performance.now()-this.at)/50)
    const mix=(list,old)=>list.map(p=>{
      const q=old.find(v=>v.id===p.id)
      if(!q||p.dead!==q.dead)return localPose(p)
      const f=me===p.id?Math.min(1.25,t+.45):t
      const angle=p.yaw-q.yaw
      const pose={...p,x:q.x+(p.x-q.x)*f,y:q.y+(p.y-q.y)*t,z:q.z+(p.z-q.z)*f,
        yaw:p.kind?q.yaw+Math.atan2(Math.sin(angle),Math.cos(angle))*t:q.yaw+angle*t}
      if(p.kind&&p.motion===q.motion){
        const delta=p.phase-q.phase
        pose.phase=q.phase+(delta<-.5?delta+1:delta)*t
        if(pose.phase>1)pose.phase-=1
      }
      if(!p.kind)for(const key of ['pitch','duck','eye','stride','land','diveTime','recover','kicking','inspect','reload','cd']){
        const delta=p[key]-q[key]
        if(['stride','pitch','duck','eye'].includes(key)||Math.abs(delta)<=.11&&(key==='diveTime'||delta<=0))
          pose[key]=q[key]+delta*t
      }
      return localPose(pose)
    })
    return {...b,players:mix(b.players,a.players),zombies:mix(b.zombies,a.zombies)}
  }
}
