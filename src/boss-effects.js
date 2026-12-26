import * as T from 'three'
import {bosses} from './bosses.js'
import {direction,RADIUS} from './physics.js'
import {glow} from './assets.js'

// One set of batches for every encounter, regardless of the number of allies.
// Only the active leader's animated hand bones are queried per frame.
const matrix=new T.Matrix4(),v=new T.Vector3(),offset=new T.Vector3(),tint=new T.Color()
const colors=Object.fromEntries(Object.entries(bosses).map(([k,b])=>[k,new T.Color(b.color)]))
const halo=new T.MeshBasicMaterial({map:glow,transparent:true,blending:T.AdditiveBlending,depthWrite:false})
const solid=new T.MeshBasicMaterial()
const floor=new T.ShaderMaterial({
  transparent:true,depthWrite:false,
  vertexShader:`
    varying vec2 uv0;
    varying vec2 world;
    varying vec3 hue;
    varying float fill;
    void main(){
      vec4 pt=instanceMatrix*vec4(position,1.);
      world=pt.xz;uv0=position.xz;hue=instanceColor;fill=instanceMatrix[1].y;
      gl_Position=projectionMatrix*modelViewMatrix*pt;
    }`,
  fragmentShader:`
    varying vec2 uv0;
    varying vec2 world;
    varying vec3 hue;
    varying float fill;
    void main(){
      float r=length(uv0);
      if(length(world)>${RADIUS.toFixed(2)}||r>1.)discard;
      float angle=atan(uv0.y,uv0.x);
      float ticks=step(.84,cos(32.*angle))*smoothstep(.87,.9,r);
      float border=smoothstep(.966,.98,r)+.6*ticks;
      float ripple=max(0.,1.-abs(r-.874)*93.);
      gl_FragColor=vec4(hue*(.6+border+.61*ripple),min(.98,.96*border+.71*ripple+fill));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
})
export class BossEffects{
  constructor(scene,batch){
    this.glows=batch(scene,new T.PlaneGeometry(),halo,320)
    this.shards=batch(scene,new T.OctahedronGeometry(1),solid,240)
    this.zones=batch(scene,new T.PlaneGeometry(2,2).rotateX(-Math.PI/2),floor,20)
    this.groups=[this.glows,this.shards,this.zones]
    this.clear()
  }
  clear(){for(const group of this.groups){group.count=0;group.visible=false}}
  push(batch,scale){
    if(batch.count>=batch.instanceMatrix.count)return
    batch.setColorAt(batch.count,tint.copy(this.color).multiplyScalar(scale))
    batch.setMatrixAt(batch.count++,matrix)
  }
  haze(x,y,z,r,intensity){
    matrix.makeRotationFromQuaternion(this.cam.quaternion)
    matrix.scale(v.setScalar(r)).setPosition(x,y,z)
    this.push(this.glows,intensity)
  }
  spark(x,y,z,size,height){
    matrix.makeScale(size,height,size).setPosition(x,y,z)
    this.push(this.shards,3.3)
  }
  ring(x,z,r,fill=.07){
    matrix.makeScale(r,fill,r).setPosition(x,.038,z)
    this.push(this.zones,1.42)
  }
  event(fx,e){
    if(!colors[e.weapon])return
    const color=colors[e.weapon],pos=new T.Vector3(e.x,e.y??.06,e.z)
    if(e.type==='surge'&&e.weapon==='juggernaut')fx.overlay(pos,color,7.3,.79,'shock',.71)
    if(e.type==='surge'||e.type==='vanquished'||e.type==='shatter'){
      const end=e.type==='shatter'
      fx.overlay(pos,color,end?4.8:3.25,.61,'shock',.92)
      pos.y=end?.46:1.21
      fx.overlay(pos,color,end?3.6:1.94,.55,'fire',.9)
      fx.spray(pos,0,end?51:22,'arcane',end?1.71:1.04,color)
      if(e.type!=='surge')fx.shake=Math.max(fx.shake,end?.054:.031)
    }
    if(e.type==='eruption'||e.type==='detonate'){
      fx.spray(pos,0,16,'arcane',1.04,color)
      fx.overlay(pos,color,1.52,.39,'fire',.92)
    }
    if(e.type==='cleave'){
      pos.y=1.03
      fx.overlay(pos,color,1.86,.22,'shock',.8)
    }
  }
  update(renderer,zombies){
    this.clear()
    this.cam=renderer.camera
    const t=renderer.time
    for(const m of zombies){
      if(!m.buff||m.dead||m.fall)continue
      this.color=colors[m.buff]
      const height=m.scale*(m.kind==='leaper'?1.28:1.71)
      for(let i=0;i<5;i++){
        const a=t*2.7+i*2.4,u=(t*.63+.2*i)%1
        const x=m.x+Math.cos(a)*(m.radius+.06),z=m.z+Math.sin(a)*(m.radius+.06)
        this.spark(x,m.y+.13+u*height,z,.015,.064*Math.sin(u*Math.PI))
        this.haze(x,m.y+.13+u*height,z,.27,.55)
      }
      this.haze(m.x,m.y+height*.89,m.z,.87,.74)
      this.ring(m.x,m.z,m.radius+.087)
    }
    const b=zombies.find(m=>m.boss)
    if(!b)return
    const actor=renderer.actors.get(b.id),cfg=bosses[b.kind]
    this.color=colors[b.kind]
    const {x,z,phase:u,motion}=b
    if(b.dead){
      const n=b.kind==='plague'||b.kind==='overlord'?34:13
      for(let i=0;i<n;i++){
        const a=i*2.41+t*.93,f=(b.age*1.25+i*.137)%1
        this.haze(x+Math.cos(a)*(.48+f*.41),.19+f*(1.13+u*1.44),z+Math.sin(a)*.74,
          .23+.52*f,(1-f)*u*1.64)
      }
    }else{
      const taunt=motion==='taunt',casting=motion==='special',wind=casting||motion==='attack'
      const power=taunt?Math.sin(Math.PI*u):wind?Math.sin(Math.PI*Math.min(1,u*1.43)):.07
      if(taunt)this.ring(x,z,.82+u*3,.11)
      for(const hand of [actor.handR,actor.handL]){
        hand.getWorldPosition(offset)
        const lord=b.kind==='overlord',level=lord?.57+power*.66:b.kind==='phantom'?power*.28:power*.68
        this.haze(offset.x,offset.y,offset.z,.37+.7*level,level)
        if(lord||power>.28)for(let i=0;i<7;i++){
          const f=(t*2.27+i/7)%1
          const dx=offset.x+.102*Math.cos(i*7+t*5),d=offset.z+.118*Math.sin(i*7+t)
          this.haze(dx,offset.y+f*.5,d,(1-f)*.4,level*.64)
          this.spark(dx,offset.y+f*.46,d,.012,.045*(1-f))
        }
      }
      if(b.kind==='plague')for(let i=0;i<14;i++){
        const h=(i*.31+t*.55)%1
        this.haze(x+Math.cos(i+t)*.49,.31+h*1.96,z+Math.sin(i+t)*.49,.84+.2*h,.34*(1-h))
      }
      if(casting&&b.kind==='butcher'&&u<.37){
        const [a,d]=direction(b.yaw)
        for(let i=1;i<12;i++)this.ring(x+i*a*.8,z+i*d*.8,.39,.17)
      }
      if(wind&&u<cfg.wind&&b.kind==='juggernaut')this.ring(x,z,casting?2.07:cfg.range,.11+u*.25)
      if(wind&&u<.59&&b.kind==='plague')this.ring(b.tx,b.tz,casting?1.09:2.44,.09+u*.19)
      if(casting&&(b.kind==='phantom'||b.kind==='butcher')&&u>.37&&u<.79){
        for(let i=1;i<7;i++)this.haze(x-b.mx*i*.024,1.05,z-b.mz*i*.024,1.69,.43-i*.049)
      }
    }
    for(const f of b.fields){
      const {x,z,age,life,type}=f
      if(type==='bolt'){
        this.spark(x,f.y,z,.148,.17)
        for(let i=0;i<9;i++){
          const s=Math.min(age,.011*i)
          this.haze(x-f.vx*s,f.y-f.vy*s,z-f.vz*s,.86-i*.074,2-i*.21)
        }
      }else if(type==='wave'){
        if(age<0)continue
        const r=age*f.radius/life
        this.ring(x,z,r,.015)
        for(let i=0;i<41;i++){
          const a=i*6.283/41
          this.haze(x+r*Math.cos(a),.15,z+r*Math.sin(a),.63,.91)
        }
      }else{
        const gas=type==='gas'
        this.ring(x,z,f.radius,age<0?.19:.38)
        if(age<0)continue
        for(let i=0;i<(gas?31:13);i++){
          const a=i*2.39+t*.5,h=(age*(gas?.55:2.17)+i*.173)%1
          const r=f.radius*(.21+.68*(i*.61%1))*(gas?1:1-h*.59)
          const y=h*(gas?1.63:2.55)*Math.min(1,(life-age)*4)
          const px=x+r*Math.sin(a),pz=z+r*Math.cos(a)
          this.haze(px,y,pz,gas?1.71:.82,(gas?.31:1.02)*(1-h*.87))
          this.spark(px,y,pz,.025,gas?.031:.43*(1-h))
        }
      }
    }
    for(const m of this.groups)if(m.count){
      m.visible=true;m.instanceMatrix.needsUpdate=true
      m.instanceColor.needsUpdate=true
    }
  }
}
