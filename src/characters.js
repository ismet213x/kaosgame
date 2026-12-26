import * as T from 'three'
import {UndeadPose} from './undead.js'
import {SurvivorPose} from './pose.js'
import {model,Rig,sprite,glow} from './assets.js'
import {weapons} from './weapons.js'
import {clamp,COLLAPSE,CORPSE_HOLD,SINK} from './physics.js'
import {strains} from './zombies.js'
import {bosses} from './bosses.js'
import {specials} from './special-zombies.js'
const smooth=x=>T.MathUtils.smoothstep(x,0,1)
const v=new T.Vector3()
const shadowGeometry=new T.PlaneGeometry(1,1)
const shadowMaterial=new T.MeshBasicMaterial({map:glow,color:0x000000,depthWrite:false,transparent:true,opacity:.95})
export class Actor extends Rig{
  constructor(name){
    super(name);this.name=name
    this.group=new T.Group();this.group.add(this.root)
    this.shadow=new T.Mesh(shadowGeometry,shadowMaterial)
    this.shadow.rotation.x=-Math.PI/2;this.shadow.scale.set(2.6,2,1);this.shadow.position.y=.023
    this.group.add(this.shadow)
    this.actions.idle.play();this.actions.run.play().setEffectiveWeight(0)
    this.actions.idle.time=Math.random()*2
    this.actions.run.time=Math.random()
    this.run=0
    this.handR=this.joint('PalmR');this.handL=this.joint('PalmL')
    this.arm=this.joint('ForeR');this.foreL=this.joint('ForeL')
    this.axis=new T.Vector3(1,0,0)
    this.tilt=0;this.angular=0
    if(!strains[name]&&!bosses[name])this.pose=new SurvivorPose(this.root)
    else this.undead=new UndeadPose(this)
    this.root.traverse(m=>{if(m.isMesh)m.castShadow=m.receiveShadow=true})
  }
  gear(p){
    if(p.weapon===this.weapon&&p.shield===this.shield)return
    this.shield=p.shield;this.weapon=p.weapon
    this.equipped?.removeFromParent();this.guard?.removeFromParent()
    this.equipped=this.guard=this.meleeRig=null
    if(p.weapon&&p.weapon!=='fists'){
      if(!weapons[p.weapon].mag){
        this.meleeRig=new Rig(p.weapon)
        this.meleeRig.actions.attack.play().paused=true
      }
      this.equipped=this.meleeRig?.root||model(p.weapon)
      this.root.add(this.equipped)
    }
    if(p.shield&&!weapons[p.weapon].mag){
      this.guard=model('shield');this.root.add(this.guard)
    }
  }
  attach(item,hand,forearm){
    // Imported rigs use different bone scales and rolls. Work in the actor's metre space.
    this.root.worldToLocal(hand.getWorldPosition(item.position))
    this.root.worldToLocal(forearm.getWorldPosition(v))
    item.position.addScaledVector(v.subVectors(item.position,v).normalize(),.064)
  }
  teamMarker(p,vs){
    if(!this.flag){
      const panel=new T.Group()
      const bar=new T.Mesh(new T.PlaneGeometry(.59,.039),new T.MeshBasicMaterial({color:vs?(p.team===0?0xff6517:0x42baff):0x63e7ba}))
      const backing=new T.Mesh(new T.PlaneGeometry(.622,.068),new T.MeshBasicMaterial({color:0x111318}))
      backing.position.z=-.005;panel.add(bar,backing);panel.position.y=2.1
      this.flag=panel;this.group.add(panel)
    }
    this.flag.visible=!p.dead&&!p.fall
    this.flag.children[0].scale.x=p.hp/100
  }
  event(e){
    if(this.dying)return
    // Special rigs already absorb the impulse through their sampled bones.
    // A second visual-only rotation would pull the plate and maul off their hitboxes.
    if(e.type==='hit'&&!specials[this.name]&&!bosses[this.name]){
      this.angular=clamp(this.angular+(this.undead?.48:2.3)+e.force*.21,.38,7)
    }
  }
  burn(){
    this.skeleton=model('bones');this.skeleton.scale.setScalar((strains[this.name]?.scale||1)*.97);this.group.add(this.skeleton)
    this.melt={value:0}
    const clones=new Map()
    this.root.traverse(o=>{
      if(!o.isMesh)return
      if(!clones.has(o.material)){
        const original=o.material,m=original.clone()
        m.customProgramCacheKey=()=>original.customProgramCacheKey()+'melt'
        m.onBeforeCompile=shader=>{
          original.onBeforeCompile(shader)
          shader.uniforms.melt=this.melt
          shader.vertexShader='varying vec3 worldP;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',
            '#include <worldpos_vertex>\nworldP=(modelMatrix*vec4(transformed,1.)).xyz;')
          shader.fragmentShader='varying vec3 worldP; uniform float melt;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
          float level=melt-worldP.y+.056*sin(worldP.x*42.)+.041*sin(worldP.z*57.+worldP.y*14.);
          if(level<0.)discard;
          outgoingLight=mix(vec3(3.,.42,.018),outgoingLight,smoothstep(0.,.14,level));
          #include <opaque_fragment>`)
        }
        clones.set(o.material,m)
      }
      o.material=clones.get(o.material)
    })
    this.materials=[...clones.values()]
    this.flames=Array.from({length:14},(_,i)=>{
      const flame=sprite(i%3===0?0xffcd4d:0xff4c08,.6,1)
      this.group.add(flame);return flame
    })
  }
  updatePose(p,dt,t){
    this.gear(p)
    const size=p.scale||1
    this.group.position.set(p.x,p.y,p.z)
    this.group.rotation.y=Math.PI+p.yaw
    this.shadow.visible=!p.fall&&!p.lava
    this.shadow.position.y=.023-p.y
    const angle=(p.hitYaw??p.yaw)-this.group.rotation.y
    this.axis.set(-Math.cos(angle),0,Math.sin(angle))
    if(this.undead){
      this.undead.mask(p.cut)
      this.group.visible=!p.burst
      if(p.burst)return
      this.undead.restore()
    }
    if(p.dead&&p.boss){
      this.undead.bossDeath(p,dt,t)
      return
    }
    if(p.dead&&!p.lava&&!p.fuse){
      this.collapse(p,size)
      return
    }
    if(this.undead)this.undead.sample(p,dt,t)
    else{
      this.run=T.MathUtils.damp(this.run,Math.hypot(p.mx,p.mz)>.2?1:0,12,dt)
      this.actions.run.setEffectiveWeight(this.run).setEffectiveTimeScale(Math.max(.9,Math.hypot(p.mx,p.mz)*.27))
      this.actions.idle.setEffectiveWeight(1-this.run)
      if(!p.block)this.actions.block?.stop()
      this.update(dt)
    }
    for(let left=dt;left>0;left-=1/90){
      const step=Math.min(left,1/90)
      this.angular+=(-this.tilt*144-this.angular*12)*step
      this.tilt+=this.angular*step
    }
    this.root.quaternion.setFromAxisAngle(this.axis,this.tilt)
    if(this.pose&&p.weapon&&!p.dead)this.pose.apply(this,p,dt,t,weapons[p.weapon])
    if(p.fall&&!p.dead)this.root.rotateZ(.41*Math.sin(t*9))
    if(p.dead&&p.lava){
      if(!this.skeleton)this.burn()
      const age=p.age
      this.group.position.y-=Math.max(0,age-2.56)*1.5
      this.melt.value=this.group.position.y+size*(2.08-age*.99)
      this.root.rotation.set(0,0,0)
      if(this.equipped)this.equipped.visible=false
      if(this.guard)this.guard.visible=false
      this.flames.forEach((f,i)=>{
        const u=(age*1.74+i*.137)%1
        f.position.set(Math.sin(i*4.7)*(.24-u*.07),.12+u*2,Math.cos(i*2.7)*.27)
        f.scale.set(.38+.26*u,.93+u*.47,1)
        f.material.opacity=(1-u)*clamp(2.83-age,0,1)*1.5
      })
    }
  }
  collapse(p,size){
    if(!this.dying){
      this.dying=true
      this.undead?.releaseGear()
      this.startTilt=this.tilt
      this.lastClip=this.undead?.current
      if(this.lastClip)for(const clip of Object.values(this.actions))if(clip!==this.lastClip)clip.stop()
      this.death=this.play('collapse',COLLAPSE,true)
      this.death.paused=true
      if(!this.lastClip)for(const name of ['attack','kick','hold','block','reload'])this.actions[name]?.stop()
      if(this.equipped)this.equipped.visible=false
      if(this.guard)this.guard.visible=false
    }
    const progress=clamp(p.age/COLLAPSE,0,1)
    if(!this.settled){
      const blend=smooth(progress*3.8)
      this.death.time=progress*this.death.getClip().duration
      this.death.setEffectiveWeight(blend)
      if(this.lastClip)this.lastClip.setEffectiveWeight(1-blend)
      else{
        this.actions.run.setEffectiveWeight(this.run*(1-blend))
        this.actions.idle.setEffectiveWeight((1-this.run)*(1-blend))
      }
      this.update(0)
      // Knee buckle, body rotation along the killing blow, a short bounce and then rest.
      const fall=smooth((progress-.09)/.73)
      const bounce=Math.sin(smooth((progress-.82)/.18)*Math.PI)*.073
      this.root.quaternion.setFromAxisAngle(this.axis,T.MathUtils.lerp(this.startTilt,Math.PI/2,fall)-bounce)
      const align=(p.hitYaw??p.yaw)-this.group.rotation.y
      this.root.rotateY(Math.atan2(Math.sin(align),Math.cos(align))*smooth(progress/.74))
      this.root.position.y=size*(.157*fall-.085*Math.sin(fall*Math.PI)+bounce*.4)
      this.root.position.x=this.axis.z*size*.28*fall
      this.root.position.z=-this.axis.x*size*.28*fall
      this.shadow.position.z=this.axis.x*size*.53*fall
      this.shadow.position.x=-this.axis.z*size*.53*fall
      this.shadow.scale.set(2.55+fall*.78,2+fall*1.33,1)
      if(progress>=1){
        this.settled=true
        this.group.updateWorldMatrix(true,false)
        this.root.updateMatrixWorld(true)
        // One exact contact measurement per body. No further animation or skin fitting while resting.
        const bounds=new T.Box3()
        this.root.traverseVisible(m=>{if(m.isMesh)bounds.expandByObject(m,true)})
        this.restY=clamp(this.root.position.y+p.y-bounds.min.y-.012,.072*size,.169*size)
      }
    }
    const sink=p.kind?smooth((p.age-COLLAPSE-CORPSE_HOLD)/SINK):0
    this.undead?.settleGear(p.age,sink)
    if(this.settled){
      this.root.position.y=this.restY-sink*size*1.1
      this.shadow.visible=sink<.38
    }
  }
  dispose(){
    this.mixer.stopAllAction();this.mixer.uncacheRoot(this.root)
    const owned=new Set()
    this.root.traverse(o=>{if(o.isSkinnedMesh)owned.add(o.skeleton)})
    for(const skeleton of owned)skeleton.dispose()
    this.group.removeFromParent()
    this.flag?.children.forEach(o=>{o.material.dispose();o.geometry.dispose()})
    this.materials?.forEach(m=>m.dispose())
    this.flames?.forEach(f=>f.material.dispose())
  }
}
