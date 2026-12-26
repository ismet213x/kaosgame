import * as T from 'three'
import {RADIUS,LAVA,clamp} from './physics.js'
import {LoosePart} from './loose-part.js'
import {BossEffects} from './boss-effects.js'
import {AcidEffects} from './acid-effects.js'
import {glow} from './assets.js'

const tips={sledge:.71,hammer:.32,katana:.99,bat:.71}
const rnd=Math.random
const unit=new T.Object3D(),v=new T.Vector3(),up=new T.Vector3(0,1,0)
const plane=new T.PlaneGeometry(),ring=new T.RingGeometry(.935,1,64)
const red=new T.Color(0x9e1421),gold=new T.Color(0xffc06e).multiplyScalar(3)
const acid=new T.Color(.95,3.9,.017)
const warm=new T.Color(0xff6714).multiplyScalar(3.6)
function pattern(){
  const c=document.createElement('canvas');c.width=c.height=128
  const ctx=c.getContext('2d')
  ctx.fillStyle='white'
  for(let i=0;i<72;i++){
    const a=i*2.4,r=54*rnd()**2
    ctx.beginPath();ctx.arc(64+r*Math.sin(a),64+r*Math.cos(a),1+(1-r/56)**3*rnd()*21,0,7);ctx.fill()
  }
  return new T.CanvasTexture(c)
}
const stain=pattern()
const at=p=>new T.Vector3(p.x,p.y,p.z)
function batch(scene,geometry,material,n){
  const b=new T.InstancedMesh(geometry,material,n)
  b.instanceMatrix.setUsage(T.DynamicDrawUsage)
  b.count=0;b.frustumCulled=false;scene.add(b)
  return b
}

export class Effects{
  constructor(scene){
    this.scene=scene
    this.particles=[];this.props=[];this.overlays=[];this.pool=[]
    this.bosses=new BossEffects(scene,batch)
    this.acid=new AcidEffects(scene,batch)
    this.bits=batch(scene,new T.BoxGeometry(),new T.MeshBasicMaterial(),384)
    this.cases=batch(scene,new T.CylinderGeometry(.012,.012,.049,8),new T.MeshStandardMaterial({color:0xffc275,metalness:.79,roughness:.28}),44)
    this.light=new T.PointLight(0xff6013,0,8);scene.add(this.light)
    this.swings=new Map()
    this.shake=0
  }
  clear(){
    this.swings.clear()
    this.acid.clear()
    this.bosses.clear()
    for(const prop of this.props)this.disposeProp(prop)
    for(const o of this.overlays)this.release(o)
    this.props=[];this.particles=[];this.overlays=[]
    this.shake=this.light.intensity=this.bits.count=this.cases.count=0
  }
  disposeProp(p){p.obj.removeFromParent();p.obj.children.forEach(c=>c.geometry.dispose())}
  release(o){o.mesh.removeFromParent();this.pool.push(o.mesh)}
  overlay(pos,color,size,life,type,opacity=1){
    if(this.overlays.length>=96)this.release(this.overlays.shift())
    const mesh=this.pool.pop()||new T.Mesh(plane,new T.MeshBasicMaterial({
      transparent:true,side:T.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2
    }))
    const mat=mesh.material,flat=type==='blood'||type==='hole',halo=type==='fire'||type==='shock'||type==='trail'
    const map=flat?stain:type==='shock'?null:glow
    if(!!mat.map!==!!map)mat.needsUpdate=true
    mat.map=map;mat.color.set(color);mat.blending=halo?T.AdditiveBlending:T.NormalBlending
    mesh.geometry=type==='shock'?ring:plane
    mesh.position.copy(pos);mesh.rotation.set(0,0,0)
    if(flat||type==='shock'){
      mesh.rotation.x=-Math.PI/2
      mesh.rotateZ(rnd()*6.28)
    }
    mesh.scale.setScalar(size);mat.opacity=opacity
    mesh.visible=true;this.scene.add(mesh);this.overlays.push({mesh,life,type,size,opacity,age:0})
    return mesh
  }
  decal(pos,blood=false,size=.14,wall=false){
    if(!wall&&Math.hypot(pos.x,pos.z)>RADIUS)return
    const mark=this.overlay(pos,blood?0x670b13:0x131114,size,blood?8:5,blood?'blood':'hole',.85)
    if(wall){
      mark.lookAt(0,pos.y,0);mark.position.x*=.999;mark.position.z*=.999
    }else{mark.position.y=.009+rnd()*.004;mark.scale.x*=1.4}
  }
  spray(pos,angle,count,kind,power=1,hue=null){
    const blood=kind==='blood',ember=kind==='ember'
    for(let i=0;i<count;i++){
      const a=kind==='blast'||kind==='acid'||kind==='arcane'?rnd()*6.28:angle+(rnd()-.5)*1.85
      const speed=ember?.4:(1+rnd()*4)*power
      const vel=new T.Vector3(-Math.sin(a)*speed,ember?1+rnd():(rnd()-.17)*5*power,-Math.cos(a)*speed)
      this.particles.push({kind,pos:pos.clone(),vel,color:hue|| (kind==='acid'?acid:blood?red:ember||kind==='blast'?warm:gold),
        life:ember?.5+rnd()*.44:.18+rnd()*.38,width:(blood?.017:.009)*(1+rnd()),spin:rnd()*9})
    }
  }
  muzzle(renderer,e,p){
    const {actors,hands,camera,fp}=renderer
    if(e.id!==p.id){
      const muzzle=actors.get(e.id)?.equipped?.getObjectByName('Muzzle')
      return muzzle?muzzle.getWorldPosition(new T.Vector3()):new T.Vector3(e.x,1.3,e.z)
    }
    const point=hands.gun.joint('Muzzle')?.getWorldPosition(new T.Vector3())
    if(point&&point.z<-.03){
      point.project(fp)
      return new T.Vector3(point.x,point.y,.7).unproject(camera).sub(camera.position).normalize().multiplyScalar(.76).add(camera.position)
    }
    return camera.localToWorld(new T.Vector3(.19,-.15,-.7))
  }
  event(renderer,e,p){
    this.bosses.event(this,e)
    const actor=renderer.actors.get(e.id),cam=renderer.camera
    const near=1-clamp(Math.hypot(p.x-e.x,p.z-e.z)/11,0,1)
    if(e.type==='sever'&&actor?.undead){
      const part=new LoosePart(actor.undead.detach(e.zone),e)
      this.scene.add(part.obj)
      this.props.push(part)
    }
    if(e.type==='hit'||e.type==='clang'){
      const pos=e.point?at(e.point):new T.Vector3(e.x,1.28,e.z)
      const steel=e.kind==='brute'||e.type==='clang'
      if(steel)this.spray(pos,(e.angle||0)+Math.PI,12,'spark',1.44)
      if(e.type==='hit'){
        this.spray(pos,e.angle,e.sever?23:e.fatal?14:6,'blood',e.sever?1.5:.8)
        if(e.sever||e.fatal||e.amount>=48)this.decal(pos.clone().add(new T.Vector3(-Math.sin(e.angle)*.52,0,-Math.cos(e.angle)*.52)),true,e.sever?.94:.63)
      }
    }
    if(e.type==='shoot'||e.type==='trace'){
      const muzzle=this.muzzle(renderer,e,p)
      if(e.type==='shoot'){
        if(e.id!==p.id){
          renderer.fireLight.position.copy(muzzle)
          renderer.fireLight.intensity=6
        }
        this.overlay(muzzle,warm,.53,.079,'fire')
        this.overlay(muzzle,0xc9c0b8,.19,.61,'smoke',.36)
        const right=e.id===p.id?v.set(1,0,0).applyQuaternion(cam.quaternion):v.set(1,0,0).applyQuaternion(actor?.group.quaternion||cam.quaternion)
        const vel=right.clone().multiplyScalar(2+rnd());vel.y=1.6+rnd()
        const start=muzzle.clone().addScaledVector(right,.085)
        if(e.id===p.id)start.lerp(cam.position,.22)
        this.particles.push({kind:'case',pos:start,vel,life:2.6,width:1,spin:rnd()*8})
      }else{
        const end=at(e.point),length=end.distanceTo(muzzle)
        if(length>.15){
          const trace=this.overlay(muzzle.clone().lerp(end,.5),gold,.027,.064,'trail',.76)
          trace.lookAt(end);trace.rotateX(Math.PI/2);trace.scale.set(.031,length*1.36,1)
        }
        if(e.surface){
          this.decal(end,false,.154,e.surface==='wall')
          this.overlay(end,0xb2a697,.27,.52,'smoke',.63)
          this.spray(end,Math.atan2(end.x-e.x,end.z-e.z),5,'spark')
        }
      }
    }
    if(e.type==='swing'&&tips[e.weapon]){
      this.swings.set(e.id,{weapon:e.weapon,elapsed:0,period:e.period})
    }
    if(e.type==='stomp')this.shake=Math.max(this.shake,near*.021)
    if(e.type==='slam'){
      const pt=at(e)
      this.shake=Math.max(this.shake,near*.063)
      this.decal(pt,false,1.21)
      this.overlay(pt,0xffc794,1.62,.33,'shock',.56)
      this.spray(pt,0,9,'spark',1.3)
      for(let i=0;i<11;i++){
        const d=.12+rnd()*.74
        const cloud=new T.Vector3(pt.x+Math.cos(i*2.4)*d,.09,pt.z+Math.sin(i*2.4)*d)
        this.overlay(cloud,0xc8ab93,.47+rnd()*.52,.38+rnd()*.39,'smoke',.75)
      }
    }
    if(e.type==='bash')this.shake=Math.max(this.shake,near*.024)
    if(e.type==='spit'||e.type==='splash'){
      const pos=at(e),hit=e.type==='splash'
      this.overlay(pos,acid,hit?1.15:.44,.18,'fire',.88)
      this.spray(pos,0,hit?21:6,'acid',hit?.79:.31)
      if(hit)this.overlay(pos,acid,1.25,.34,'shock',.7)
    }
    if(e.type==='blast'){
      const pos=at(e)
      this.shake=Math.max(this.shake,near*.115)
      this.light.position.copy(pos);this.light.intensity=225
      this.spray(pos,0,64,'blast',2.42)
      this.overlay(pos,warm,3.4,.42,'fire',1.6)
      this.overlay(pos,0x62534c,2.1,1.41,'smoke',.77)
      this.overlay(new T.Vector3(e.x,.066,e.z),warm,4.85,.46,'shock',.95)
      this.decal(pos,false,2.34)
    }
  }
  trails({actors,hands,camera,fp},p,dt){
    for(const [id,s] of this.swings){
      s.elapsed+=dt
      const local=id===p.id,rig=local?hands.gun:actors.get(id)?.meleeRig
      if(!rig||(local?hands.id:actors.get(id).weapon)!==s.weapon||s.elapsed>s.period+.1){this.swings.delete(id);continue}
      const action=rig.actions.attack,u=action.time/action.getClip().duration
      if(u<.24||u>.55)continue
      const pt=rig.joint('Motion').localToWorld(new T.Vector3(0,tips[s.weapon],0))
      if(local){
        // Project the viewmodel tip into the world camera so the streak follows a turn.
        const distance=-pt.z
        pt.project(fp)
        pt.z=.7
        pt.unproject(camera).sub(camera.position).normalize().multiplyScalar(Math.max(.38,distance)).add(camera.position)
      }
      if(s.prev){
        const length=pt.distanceTo(s.prev)
        if(length>.005&&length<1.15){
          const blade=s.weapon==='katana'
          const m=this.overlay(pt.clone().lerp(s.prev,.5),blade?0xbde9ff:0xffdfbc,.08,.091,'slash',.28)
          m.quaternion.copy(camera.quaternion)
          const delta=v.subVectors(pt,s.prev).applyQuaternion(camera.quaternion.clone().invert())
          m.rotateZ(Math.atan2(delta.y,delta.x))
          m.scale.set(length*2.3,blade?.035:.087,1)
        }
      }
      s.prev=pt
    }
  }
  update(renderer,events,p,zombies,dt){
    this.acid.update(zombies,dt)
    this.bosses.update(renderer,zombies)
    this.shake*=Math.exp(-dt*10)
    this.light.intensity*=Math.exp(-dt*9)
    for(const z of zombies)if(z.kind==='exploder'&&!z.burst&&!z.lava&&rnd()<dt*(z.fuse?55:8)){
      this.spray(new T.Vector3(z.x+.37*(rnd()-.5),z.y+1.3,z.z+.37*(rnd()-.5)),0,z.fuse?5:1,'ember')
    }
    this.overlays=this.overlays.filter(o=>{
      o.age+=dt
      const t=o.age/o.life
      if(t>=1){this.release(o);return false}
      if(t<0)return true
      const m=o.mesh
      m.visible=true
      m.material.opacity=o.opacity*(1-t**(o.life>2?5:1))
      if(o.type==='smoke'||o.type==='fire'){
        m.quaternion.copy(renderer.camera.quaternion)
        m.scale.setScalar(o.size*(1+t*2.2))
        if(o.type==='smoke')m.position.y+=dt*.54
      }
      if(o.type==='shock')m.scale.setScalar(o.size*(1-(1-t)**2))
      return true
    })
    for(const e of events)this.event(renderer,e,p)
    this.trails(renderer,p,dt)
    this.props=this.props.filter(part=>{
      if(part.step(dt))return true
      this.disposeProp(part)
      return false
    })
    this.bits.count=this.cases.count=0
    if(this.particles.length>420)this.particles.splice(0,this.particles.length-420)
    this.particles=this.particles.filter(b=>{
      const casing=b.kind==='case',batch=casing?this.cases:this.bits
      const {pos,vel}=b
      if((b.life-=dt)<=0||pos.y<LAVA||batch.count>=batch.instanceMatrix.count)return false
      if(casing){
        this.ballistic(pos,vel,dt,.013)
        unit.rotation.set(Math.PI/2+Math.min(1,(pos.y-.013)*50)*Math.sin(b.life*21),b.spin+b.life*1.5,0)
        unit.scale.setScalar(1)
      }else{
        if(b.kind!=='ember')vel.y-=dt*12
        pos.addScaledVector(vel,dt)
        if(pos.y<0&&Math.hypot(pos.x,pos.z)<RADIUS)return false
        unit.quaternion.setFromUnitVectors(up,v.copy(vel).normalize())
        const w=b.width*Math.min(1,b.life*8)
        unit.scale.set(w,w*(b.kind==='blood'?2.2:6.4),w)
        batch.setColorAt(batch.count,b.color)
      }
      unit.position.copy(pos);unit.updateMatrix();batch.setMatrixAt(batch.count++,unit.matrix)
      return true
    })
    for(const m of [this.bits,this.cases]){
      m.instanceMatrix.needsUpdate=true
      if(m.instanceColor)m.instanceColor.needsUpdate=true
      m.visible=!!m.count
    }
  }
  ballistic(pos,vel,dt,r){
    for(let left=dt;left>0;left-=1/90){
      const h=Math.min(left,1/90)
      vel.y-=17*h;pos.addScaledVector(vel,h)
      if(pos.y<r&&Math.hypot(pos.x,pos.z)<RADIUS){
        pos.y=r;vel.y=Math.abs(vel.y)*.33
        vel.x*=.83;vel.z*=.83
      }
    }
  }
}
