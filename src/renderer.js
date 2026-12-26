import * as T from 'three'
import {Effects} from './effects.js'
import {Bloom} from './bloom.js'
import {Arena} from './arena.js'
import {Actor} from './characters.js'
import {Hands} from './viewmodel.js'
import {landing,prone,kicks} from './locomotion.js'
import {kickPhase} from './pose.js'
import {lighting,foundryProbe} from './assets.js'
import {direction,PITCH_LIMIT} from './physics.js'

export class Renderer{
  constructor(canvas,quality){
    this.gl=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
    this.gl.autoClear=false
    this.gl.shadowMap.type=T.PCFSoftShadowMap
    this.bloom=new Bloom(this.gl)
    this.gl.toneMapping=T.ACESFilmicToneMapping;this.gl.toneMappingExposure=1.07
    this.camera=new T.PerspectiveCamera(73,1,.039,85)
    this.camera.rotation.order='YXZ'
    this.fp=new T.PerspectiveCamera(65,1,.012,4)
    this.view=new T.Scene();lighting(this.view)
    this.view.environment=foundryProbe()
    this.view.environmentIntensity=.71
    this.arena=new Arena(this.gl)
    this.actors=new Map()
    this.frustum=new T.Frustum()
    this.viewProjection=new T.Matrix4()
    this.volume=new T.Sphere()
    this.resize(quality)
    this.time=0;this.flash=0
    this.stands=[]
    const scene=this.arena.scene
    for(let i=0;i<5;i++){
      const stand=new T.Group()
      const base=new T.Mesh(new T.CylinderGeometry(.63,.69,.126,48),new T.MeshStandardMaterial({color:0x343940,metalness:.52,roughness:.49}))
      stand.add(base)
      const light=new T.Mesh(new T.TorusGeometry(.62,.012,6,56),new T.MeshBasicMaterial({color:0xff7111}))
      light.rotation.x=-Math.PI/2;light.position.y=.066;stand.add(light)
      this.stands.push(stand);scene.add(stand)
    }
    this.stageLight=new T.PointLight(0xff8d52,7,5,1.6);scene.add(this.stageLight)
    this.stageLight.position.set(1,1.92,1.76)
    this.fireLight=new T.PointLight(0xffb146,0,5);scene.add(this.fireLight)
    this.fx=new Effects(scene)
  }
  resize(quality){
    this.quality=quality
    this.gl.shadowMap.enabled=quality>0
    this.gl.setPixelRatio(Math.min(devicePixelRatio,[.7,1,1.55][quality]))
    this.gl.setSize(innerWidth,innerHeight,false)
    for(const cam of [this.camera,this.fp]){cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()}
  }
  frame(dt){
    this.time+=dt
    this.gl.clear()
    this.arena.update(dt,this.quality)
    this.stageLight.visible=false;this.fireLight.intensity=0
    for(const s of this.stands)s.visible=false
  }
  sync(list,dt){
    const ids=new Set(list.map(p=>p.id))
    for(const [id,a] of this.actors)if(!ids.has(id)){
      a.dispose();this.actors.delete(id)
    }
    for(const p of list){
      const key=p.kind||p.character
      let actor=this.actors.get(p.id)
      if(!actor||actor.name!==key||(!p.dead&&actor.wasDead)){
        actor?.dispose()
        actor=new Actor(key);this.arena.scene.add(actor.group);this.actors.set(p.id,actor)
      }
      actor.wasDead=p.dead
      actor.updatePose(p,dt,this.time)
    }
  }
  preview(roster,lobby,dt,rotation=0){
    this.frame(dt);this.stageLight.visible=true
    const cam=this.camera
    const small=innerWidth<780&&innerHeight>570
    const shift=small?0:lobby?.12:.15
    cam.setViewOffset(innerWidth,innerHeight,-innerWidth*shift,small?innerHeight*.135:0,innerWidth,innerHeight)
    cam.position.set(0,lobby?1.46:1.18,lobby?Math.max(4.86,(small?7.7:9.74)/cam.aspect):small&&cam.aspect<.85?4.27:3.23)
    cam.fov=lobby?43:47;cam.lookAt(0,1.01,0);cam.updateProjectionMatrix()
    const points=[0,-1,1,-2,2]
    const list=roster.map((p,i)=>({
      ...p,mx:0,mz:0,hit:0,x:points[i]*1.21,y:.142,z:-Math.abs(points[i])*.46,
      yaw:Math.PI+(lobby?-.17*points[i]:rotation-.19)
    }))
    this.stands.forEach((s,i)=>{
      s.visible=lobby||!i
      s.position.set(points[i]*1.21,.073,-Math.abs(points[i])*.46)
      s.children[1].material.color.set(i<list.length?0xff6b11:0x63727d)
    })
    this.sync(list,dt)
    this.bloom.draw(this.arena.scene,cam,this.quality)
  }
  match(state,id,events,dt,look){
    const p=state.players.find(a=>a.id===id)
    if(!p)return
    this.frame(dt)
    const cam=this.camera;cam.clearViewOffset()
    const external=p.dead||p.fall
    this.sync([...state.players.filter(a=>a.id!==id||external),...state.zombies],dt)
    if(this.hands?.character!==p.character){
      this.hands?.dispose()
      this.hands=new Hands(p.character);this.view.add(this.hands.root)
    }
    if(this.hands.id!==p.weapon)this.hands.equip(p.weapon)
    for(const e of events){
      this.actors.get(e.id)?.event(e)
      if(e.id===id)this.hands.event(e)
      if(e.type==='hit'&&e.by===id){
        this.hands.impact=Math.min(.064,.014+e.force*.002)
        if(!this.hands.w.mag)this.hands.freeze=e.weapon==='sledge'?.069:.038
      }
      if(e.type==='shoot'&&e.id===id)this.flash=.056+dt
    }
    const [dx,dz]=direction(look.yaw)
    this.flash=Math.max(0,this.flash-dt)
    if(this.flash){this.fireLight.position.set(p.x+dx,p.y+p.eye-.16,p.z+dz);this.fireLight.intensity=4}
    if(external){
      const r=Math.hypot(p.x,p.z)||1
      if(p.fall){
        const retreat=Math.min(3.45,19.88-r),side=Math.sqrt(3.45**2-retreat**2)
        cam.position.set(p.x+(p.x*retreat-p.z*side)/r,Math.max(p.y+1.98,-1.69),p.z+(p.z*retreat+p.x*side)/r)
      }
      else cam.position.set(p.x-dx*3,2.75,p.z-dz*3)
      cam.lookAt(p.x,p.y+.83,p.z);cam.fov=61
    }else{
      const sprint=this.hands.sprint,flat=prone(p),kick=kickPhase(p),dip=landing(p)
      const gait=p.air||p.recover?0:Math.min(1,Math.hypot(p.mx,p.mz)*.22)*(p.aim?.23:1)
      const bob=Math.sin(p.stride)*(.014+.021*sprint)*gait
      cam.position.set(p.x,p.y+p.eye+bob-.115*dip,p.z)
      const pitch=look.pitch+p.recoil+p.hit*.14-kick*.065-.057*dip-.12*flat
      const roll=p.hit*.116+kick*kicks[p.character].roll+Math.sin(p.stride*.5)*gait*.022*sprint
      cam.rotation.set(T.MathUtils.clamp(pitch,-PITCH_LIMIT,PITCH_LIMIT),look.yaw,
        roll+flat*(p.diving?.085:.32)-.05*dip,'YXZ')
      const fov=75+8*sprint+5*kick+(p.diving?12:0)-p.duck*2
      cam.fov=T.MathUtils.damp(cam.fov,p.aim?(p.weapon==='sniper'?14:46):fov,17,dt)
    }
    cam.updateProjectionMatrix()
    for(const other of state.players){
      const actor=this.actors.get(other.id)
      if(other.id===id||!actor)continue
      actor.teamMarker(other,state.mode==='vs')
      actor.flag.lookAt(cam.position)
    }
    if(!external)this.hands.update(p,dt,this.time,look)
    cam.updateMatrixWorld()
    // Cull whole rigs with a generous bound for limbs, moving shadows and death poses.
    this.frustum.setFromProjectionMatrix(this.viewProjection.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
    for(const z of state.zombies){
      this.volume.center.set(z.x,z.y+.93*z.scale,z.z)
      this.volume.radius=(z.dead?3:2.14)*z.scale
      this.actors.get(z.id).group.visible=!z.burst&&this.frustum.intersectsSphere(this.volume)
    }
    this.fx.update(this,events,p,state.zombies,dt)
    if(this.fx.shake>.0005){
      cam.position.y+=this.fx.shake*Math.sin(this.time*68)
      cam.rotation.z+=this.fx.shake*Math.cos(this.time*47)*.3
    }
    this.bloom.draw(this.arena.scene,cam,this.quality)
    if(!external){
      this.gl.clearDepth();this.gl.render(this.view,this.fp)
    }
  }
  reset(){
    this.sync([],0)
    this.hands?.dispose();this.hands=null
    this.fx.clear()
  }
}
