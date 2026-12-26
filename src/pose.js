import * as T from 'three'
import {model} from './assets.js'
import {kicks,prone,landing,INSPECT} from './locomotion.js'
import {clamp} from './physics.js'

const smooth=(x,a=0,b=1)=>T.MathUtils.smoothstep(x,a,b)
const rad=Math.PI/180
const rotation=new T.Quaternion(),euler=new T.Euler()
// Map anatomical rotations into the bind axes of each imported skeleton.
export class Pose {
  constructor(root){
    this.bones={}
    root.updateMatrixWorld(true)
    root.traverse(b=>{
      if(!b.isBone)return
      const axis=b.getWorldQuaternion(new T.Quaternion())
      this.bones[b.name]={b,axis,inv:axis.clone().invert(),rest:b.quaternion.clone()}
    })
  }
  set(name,x=0,y=0,z=0,weight=1){
    const {b,inv,axis,rest}=this.bones[name]
    rotation.setFromEuler(euler.set(x*rad,y*rad,z*rad,'YXZ')).premultiply(inv).multiply(axis).premultiply(rest)
    b.quaternion.slerp(rotation,weight)
  }
  leg(side,a,b,c,spread=0,weight=1){
    this.set('Thigh'+side,-a,spread,0,weight)
    this.set('Shin'+side,b,0,0,weight)
    this.set('Foot'+side,a-b-c,0,0,weight)
  }
}

export function kickPhase(p){
  if(!p.kicking)return 0
  const style=kicks[p.character],u=1-p.kicking/style.duration
  return smooth(u,.02,style.contact)*(1-smooth(u,style.contact+.045,.97))
}

// Clone the actual skinned legs. The index subset and vertex streams are shared
// between matches. This keeps the original foot bones, shoe materials and seams.
const lower=new WeakMap()
function legsOnly(mesh){
  const g=mesh.geometry
  if(!lower.has(g)){
    const ids=g.index.array,index=[],below=[],v=new T.Vector3()
    for(let i=0;i<g.attributes.position.count;i++)
      below.push(mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld).y<.79)
    for(let i=0;i<ids.length;i+=3)
      if(below[ids[i]]&&below[ids[i+1]]&&below[ids[i+2]])index.push(ids[i],ids[i+1],ids[i+2])
    const subset=new T.BufferGeometry()
    for(const [key,value] of Object.entries(g.attributes))subset.setAttribute(key,value)
    subset.setIndex(index)
    lower.set(g,subset)
  }
  mesh.geometry=lower.get(g)
  mesh.visible=mesh.geometry.index.count>0
  mesh.morphTargetInfluences=undefined
}

export class ViewLegs {
  constructor(name){
    this.root=model(name)
    this.pose=new Pose(this.root)
    this.hip=this.root.getObjectByName('ThighR').getWorldPosition(new T.Vector3()).y
    this.root.traverse(o=>{if(o.isSkinnedMesh)legsOnly(o)})
    this.root.rotation.y=Math.PI
    this.root.visible=false
  }
  update(p){
    const root=this.root,style=kicks[p.character],kor=p.character==='kor',ada=p.character==='ada'
    const flat=prone(p)
    root.visible=!!(p.kicking||flat)
    if(!root.visible)return
    if(p.kicking){
      const u=1-p.kicking/style.duration
      const chamber=smooth(u,0,.29)*(1-smooth(u,.57,1))
      const snap=smooth(u,style.contact-(ada?.125:.19),style.contact)*(1-smooth(u,style.contact+(ada?.035:.09),.79))
      const twist=ada?13:kor?-16:5
      root.position.set(-.03*chamber,-this.hip-.65+chamber*(ada?.125:kor?.105:.165),.072-.11*snap)
      this.pose.leg('L',0,0,0)
      this.pose.leg('R',chamber*(ada?133:kor?122:116)-snap*(ada?22:kor?17:14),
        chamber*(ada?114:112)-snap*(ada?102:kor?104:98),chamber*45+snap*(ada?21:kor?37:47),chamber*twist-snap*(twist-4))
    }else{
      const extension=p.diving?smooth(p.diveTime,.06,.225):smooth(p.recover,.22,.64)
      root.position.set(0,-this.hip-.64+flat*(p.diving?.2:.39),.072-.072*extension)
      for(const j of [-1,1]){
        this.pose.leg(j>0?'L':'R',(123-19*extension)*flat,
          (110-98*extension+j*4)*flat,(37+40*extension+j*7)*flat,j*(3+7*(1-extension)))
      }
    }
  }
  dispose(){
    const skins=new Set()
    this.root.traverse(m=>{if(m.isSkinnedMesh)skins.add(m.skeleton)})
    skins.forEach(s=>s.dispose())
    this.root.removeFromParent()
  }
}


// Two-bone IK in actor space. Each rig has different proportions and bone rolls.
// A knee/elbow pole controls the bend plane independently of the end effector.
const vec=()=>new T.Vector3()
const q=()=>new T.Quaternion()
const point=(root,bone)=>root.worldToLocal(bone.getWorldPosition(vec()))
function aim(root,bone,next,target){
  const start=point(root,bone)
  const dir=point(root,next).sub(start).normalize()
  const turn=q().setFromUnitVectors(dir,target.clone().sub(start).normalize())
  const parent=root.getWorldQuaternion(q()).invert().multiply(bone.parent.getWorldQuaternion(q()))
  bone.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent))
}
function reach(root,a,b,c,target,pole){
  const start=point(root,a),joint=point(root,b)
  const length=start.distanceTo(joint),end=point(root,c).distanceTo(joint)
  const axis=target.clone().sub(start)
  const d=clamp(axis.length(),Math.abs(length-end)+.001,length+end-.001)
  axis.normalize()
  const along=(d*d+length*length-end*end)/(2*d)
  pole.addScaledVector(axis,-pole.dot(axis)).normalize()
  joint.copy(start).addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,length*length-along*along)))
  aim(root,a,b,joint);aim(root,b,c,start.addScaledVector(axis,d))
}

export class SurvivorPose extends Pose{
  constructor(root){
    super(root)
    this.root=root;this.gait=this.sprint=this.jump=0
    this.hip=point(root,this.bones.Hips.b).y
    this.ankles={}
    for(const side of ['R','L']){
      this.ankles[side]=point(root,this.bones['Foot'+side].b)
      for(const finger of this.bones['Palm'+side].b.children){
        if(!/1$/.test(finger.name))continue
        const thumb=finger.name.includes('Thumb')
        let bone=finger
        // Curl around the palm using the finger row as the hinge axis.
        const palm=this.bones['Palm'+side].b
        const row=s=>point(root,palm.children.find(d=>d.name.endsWith(s+'1')))
        const hinge=row('Index').sub(row('Ring')).normalize()
        for(let i=0;bone&&i<3;i++,bone=bone.children[0]){
          const local=hinge.clone().applyQuaternion(bone.getWorldQuaternion(q()).invert())
          bone.rotateOnAxis(local,(side==='R'?1:-1)*(thumb?.43:i===1?1.35:1.02))
        }
      }
    }
  }
  limb(side,leg,target,pole){
    const names=leg?['Thigh','Shin','Foot']:['Arm','Fore','Palm']
    const [a,b,c]=names.map(n=>this.bones[n+side])
    for(const bone of [a,b,c])bone.b.quaternion.copy(bone.rest)
    reach(this.root,a.b,b.b,c.b,target,pole)
    if(leg){
      // Keep planted soles level while the knee flexes.
      const inv=b.b.getWorldQuaternion(q()).invert()
      c.b.quaternion.copy(inv.multiply(this.root.getWorldQuaternion(q())).multiply(c.axis))
    }
  }
  apply(actor,p,dt,time,w){
    const root=this.root,flat=prone(p),kick=kickPhase(p),c=p.duck
    const speed=Math.hypot(p.mx,p.mz),phase=p.stride*.5
    const drift=landing(p)
    this.gait=T.MathUtils.damp(this.gait,!p.air&&!p.recover&&speed>.12?1:0,16,dt)
    this.jump=T.MathUtils.damp(this.jump,p.air&&!p.diving?1:0,21,dt)
    this.sprint=T.MathUtils.damp(this.sprint,p.sprinting?1:0,13,dt)
    const walk=this.gait,sprint=this.sprint,air=this.jump
    const wave=Math.cos(phase),bounce=Math.sin(p.stride)*.026*walk
    const reload=p.reload?1-p.reload/w.reload:0,load=Math.sin(Math.PI*reload)
    const inspect=p.inspect?1-p.inspect/INSPECT:0,check=Math.sin(Math.PI*inspect)
    const duration=w.period,stroke=p.cd&&!p.kicking?clamp(1-p.cd/duration,0,1):0
    const shot=w.mag?Math.sin(Math.PI*stroke)*Math.exp(-4*stroke)*2.9:0
    const swing=w.mag?0:smooth(stroke,.14,.37)*(1-smooth(stroke,.47,.95))
    const wind=w.mag?0:Math.sin(Math.PI*clamp(stroke/.36,0,1))
    const melee=actor.meleeRig
    const follow=melee?smooth(stroke,.35,.57)*(1-smooth(stroke,.64,.94)):0
    const twist=melee?(p.weapon==='hammer'?12:32)*(swing*.62+follow*.64-wind*.84):18*wind-29*swing
    const curl=p.recover?Math.sin(Math.PI*smooth(p.recover,0,.7)):0
    const lean=(p.diving?73:89)*flat-18*curl
    root.rotateX(-lean*rad)
    // Rotate about the hips. Keep the spine above the grate even at 90 degrees.
    const hipY=T.MathUtils.lerp(this.hip-.415*c+bounce-.074*walk,p.diving?.32:.175,flat)
    root.position.set(.021*wave*walk,
      hipY-this.hip*Math.cos(lean*rad)-.093*drift-.13*curl,
      this.hip*Math.sin(lean*rad))
    actor.shadow.position.y=.023-p.y
    actor.shadow.scale.set(2.6,2+flat*1.6,1)
    if(actor.flag)actor.flag.position.y=p.height+.27
    const pitch=clamp(p.pitch,-1,1)
    this.set('Spine',5*c+11*sprint-13*kick-12*shot+9*air+18*curl+1.5*Math.sin(time*2.3),wave*walk*9,4*wave*walk)
    this.set('Chest',6*c-13*pitch+10*check,twist+13*check,5*load)
    this.set('Head',-27*pitch-7*sprint+18*check+26*flat,-9*wave*walk,0)
    const dx=(-p.mx*Math.cos(p.yaw)+p.mz*Math.sin(p.yaw))/Math.max(speed,.1)
    const dz=(-p.mx*Math.sin(p.yaw)-p.mz*Math.cos(p.yaw))/Math.max(speed,.1)
    for(const j of [1,-1]){
      const side=j>0?'L':'R',a=this.ankles[side]
      const stride=-j*wave*walk*(.39+.116*sprint-.15*c)
      const step=Math.max(0,Math.sin(phase)*j)*walk
      const foot=vec().set(a.x+j*(.037+.058*c)+dx*stride,
        a.y-root.position.y+step*(.16+sprint*.19),a.z+dz*stride+.08*c)
      if(flat>.001){
        this.leg(side,flat*(5+j*3)+curl*66+9,15*flat+curl*91+7,flat*8,j*6)
      }else{
        this.limb(side,true,foot,vec().set(j*(.14+.33*c),.02,1))
        if(air>.001)this.leg(side,44+j*21,74+j*3,-28,j*6,air)
        if(j<0&&p.kicking){
          const u=1-p.kicking/kicks[p.character].duration
          const lift=smooth(u,0,.28)*(1-smooth(u,.59,1))
          this.leg(side,115-kick*15,107-kick*99,75*kick,(p.character==='ada'?14:-9)*(1-kick),lift)
        }
      }
    }
    const right=vec(),left=vec(),fists=p.weapon==='fists'
    const breathe=Math.sin(time*2.3)*.009
    if(w.mag){
      right.set(-.161+.081*check,1.31+breathe+.12*Number(p.aim)+.19*pitch+.069*shot-.08*load,.346-.09*shot)
      left.set(.028,1.34+.32*pitch+.11*Number(p.aim),['pistol','heavy'].includes(p.weapon)?.395:.58)
      left.lerp(vec().set(-.066,1.12+.18*reload,.404),load)
      left.lerp(vec().set(.136,1.286,.35),check)
    }else{
      const jab=fists&&p.combo===-1
      right.set(-.212-.135*wind+.186*swing,1.29+breathe+.22*wind+.18*check+.13*swing,.287-.167*wind+(jab?0:.34*swing))
      left.set(.204-(jab?.182*swing:0),1.29-breathe+(jab?.12*swing:0),.315+(jab?.32*swing:0))
      if(melee){
        // Use the same baked swing and contact frame as the first-person rig.
        const attack=melee.actions.attack
        attack.time=stroke*attack.getClip().duration
        melee.update(0)
        const base=p.weapon==='hammer'?-.26:p.weapon==='sledge'?-.78:-.58
        const roll=p.weapon==='katana'?.29:.07
        melee.root.rotation.set(base,Math.PI+.77*check*Math.sin(inspect*Math.PI*2),0,'YXZ')
        melee.root.rotateZ(roll+.95*check)
        this.gripDelta=melee.joint('Motion').position.clone().applyQuaternion(melee.root.quaternion)
        right.set(-.212,1.30+breathe+.18*check,.287).add(this.gripDelta)
        right.y+=.115*swing+.08*pitch
      }
      if(p.block)left.set(.066,1.247,.443)
    }
    const pump=sprint*(1-flat)*(p.cd||p.inspect||p.reload?0:1)
    for(const j of [1,-1]){
      const hand=j===1?left:right
      hand.lerp(vec().set(.244*j,1.05+.29*j*wave,.18+.27*j*wave),pump*.84)
      hand.lerp(vec().set(j*.427,1.11,.25),air*.64+kick*.34)
      hand.lerp(vec().set(j*.31,.92,.163),flat)
      this.limb(j===1?'L':'R',false,hand,vec().set(j*.68,-1,-.43))
    }
    if(actor.equipped){
      actor.attach(actor.equipped,actor.handR,actor.arm)
      if(melee){
        actor.equipped.position.sub(this.gripDelta)
        if(!p.block&&(p.weapon==='sledge'||p.weapon==='katana')&&flat<.05){
          const hand=vec().set(0,p.weapon==='sledge'?.24:.083,0)
          root.worldToLocal(melee.joint('Motion').localToWorld(hand))
          left.lerp(hand,(1-check)*(1-air)*(1-pump))
          this.limb('L',false,left,vec().set(.61,-1,-.43))
        }
      }else actor.equipped.rotation.set(pitch+.13*shot+.18*load-.39*sprint,
        Math.PI+.77*check*Math.sin(inspect*Math.PI*2)+.6*load,
        .95*check+.69*load-.36*pump,'YXZ')
      actor.equipped.visible=flat<.65
      const slide=actor.equipped.getObjectByName('Slide'),mag=actor.equipped.getObjectByName('Magazine')
      if(slide)slide.position.z=.057*(shot+Math.max(0,1-Math.abs(reload-.82)*14))
      if(mag){
        mag.position.y=-.205*smooth(reload,.16,.4)*(1-smooth(reload,.4,.63))
        mag.position.x=-.085*smooth(reload,.26,.39)*(1-smooth(reload,.41,.59))
      }
      if(!p.block&&w.mag&&flat<.05){
        const pistol=['pistol','heavy'].includes(p.weapon),compact=pistol||p.weapon==='uzi'
        const support=vec().set(-.064,pistol?-.036:.044,pistol?.034:p.weapon==='uzi'?-.09:-.214)
        if(mag&&p.reload){
          const rack=smooth(reload,.63,.76)
          const magGrip=vec().set(mag.position.x-.025,mag.position.y-.015,compact?.052:-.086)
          magGrip.lerp(vec().set(-.061,.09,.015),rack)
          support.lerp(magGrip,smooth(reload,0,.15)*(1-smooth(reload,.84,1)))
        }
        support.applyQuaternion(actor.equipped.quaternion).add(actor.equipped.position)
        left.lerp(support,(1-check)*(1-air)*(1-pump))
        this.limb('L',false,left,vec().set(.61,-1,-.43))
      }
    }
    if(actor.guard){
      actor.attach(actor.guard,actor.handL,actor.foreL)
      actor.guard.position.z+=.1;actor.guard.rotation.set(0,p.block?Math.PI:Math.PI*.57,0)
      actor.guard.visible=flat<.4
    }
  }
}
