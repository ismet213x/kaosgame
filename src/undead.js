import * as T from 'three'
import {react,parts} from './hitboxes.js'
const v=new T.Vector3(),rot=new T.Quaternion(),axis=new T.Quaternion()
const rad=Math.PI/180
const toolRests=new WeakMap()

// Bake just the severed triangles in their current skinned pose. No extra mixer or skeleton.
function bake(nodes){
  const prop=new T.Group()
  const jointBounds=new T.Box3()
  for(const node of nodes)node.traverse(m=>{
    if(!m.isMesh)return
    const g=new T.BufferGeometry(),source=m.geometry
    const pos=new T.BufferAttribute(new Float32Array(source.attributes.position.count*3),3)
    for(let i=0;i<pos.count;i++){
      m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld)
      pos.setXYZ(i,v.x,v.y,v.z)
      if(node===nodes[0])jointBounds.expandByPoint(v)
    }
    g.setAttribute('position',pos)
    for(const name of ['uv','color']){
      const attr=source.attributes[name]
      if(attr)g.setAttribute(name,attr.clone())
    }
    if(source.index)g.setIndex(source.index.clone())
    g.computeVertexNormals()
    const mesh=new T.Mesh(g,m.material)
    mesh.castShadow=true;prop.add(mesh)
  })
  new T.Box3().setFromObject(prop).getCenter(prop.position)
  for(const m of prop.children)m.position.copy(prop.position).negate()
  return {obj:prop,pivot:jointBounds.getCenter(new T.Vector3())}
}

export class UndeadPose{
  constructor(actor){
    this.actor=actor
    this.parts={}
    for(const [zone,bit] of Object.entries(parts)){
      const side=zone[3],head=zone==='head',leg=zone.startsWith('leg')
      const key=head?'HeadPart':(leg?'Leg':'Limb')+side
      const cap=actor.joint(head?'NeckSocket':(leg?'HipSocket':'Socket')+side)
      const nodes=['Skin','Plate','Claw','Tool'].map(type=>actor.joint(key+type)).filter(Boolean)
      if(head)nodes.push(actor.joint('EyesAndCore'))
      const joint=actor.joint(key+'Joint')
      if(!joint)continue
      joint.visible=false
      this.parts[zone]={bit,cap,nodes,joint}
    }
    this.mask(0)
    this.offsets=[];this.applyBend=this.bend.bind(this)
    this.spine=actor.joint('Spine')
    this.scale=this.spine.scale.clone()
    this.current=actor.actions.idle
  }
  mask(bits){
    if(this.bits===bits)return
    this.bits=bits
    for(const {bit,cap,nodes} of Object.values(this.parts)){
      cap.visible=!!(bit&bits)
      for(const node of nodes)node.visible=!cap.visible
    }
  }
  detach(zone){
    const {joint,nodes}=this.parts[zone]
    this.actor.group.updateWorldMatrix(true,false)
    this.actor.root.updateMatrixWorld(true)
    const {obj,pivot}=bake([joint,...nodes])
    const end=zone==='head'?obj.position:this.actor.joint((zone.startsWith('leg')?'Foot':'Palm')+zone[3]).getWorldPosition(new T.Vector3())
    return {obj,pivot,axis:end.clone().sub(pivot).normalize()}
  }
  bossDeath(p,dt,t){
    this.sample(p,dt,t)
    if(!this.released&&p.age>=.63){
      this.released=true
      for(const side of ['R','L']){
        const node=this.actor.joint('Relic'+side)
        if(node)this.dropItem(node,side,true)
      }
    }
    const sink=T.MathUtils.smoothstep(p.phase,.89,1)
    this.settleGear(Math.max(0,p.age-.63),sink)
    this.actor.root.position.y=-sink*p.scale*.86
    this.actor.shadow.visible=sink<.4
  }
  releaseGear(){
    const name=this.actor.name
    if(name!=='crusher'&&name!=='riot')return
    const side=name==='crusher'?'R':'L'
    this.dropItem(this.actor.joint('Limb'+side+'Tool'),side,false)
  }
  dropItem(node,side,boss){
    const {group,handR,handL}=this.actor
    const maul=!boss&&side==='R'
    // A detached arm already carries its equipment. For an intact grip the
    // whole tool is rigidly weighted to one palm, so no vertex bake is needed.
    if(!node.visible)return
    group.updateWorldMatrix(true,true)
    const obj=new T.Group(),bounds=new T.Box3()
    let skin
    node.traverse(m=>{
      if(!m.isSkinnedMesh)return
      skin=m
      const mesh=new T.Mesh(m.geometry,m.material)
      mesh.castShadow=mesh.receiveShadow=true
      if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox()
      bounds.union(mesh.geometry.boundingBox)
      obj.add(mesh)
    })
    const palm=side==='R'?handR:handL
    const id=skin.skeleton.bones.indexOf(palm)
    const matrix=group.matrixWorld.clone().invert().multiply(palm.matrixWorld)
      .multiply(skin.skeleton.boneInverses[id]).multiply(skin.bindMatrix)
    const center=bounds.getCenter(new T.Vector3())
    for(const child of obj.children)child.position.copy(center).negate()
    matrix.decompose(obj.position,obj.quaternion,obj.scale)
    obj.position.copy(center).applyMatrix4(matrix)
    let rest=toolRests.get(skin.geometry)
    if(!rest){
      // Tip the haft until its ferrule and the hammer head both touch the grate.
      const end=new T.Quaternion().setFromEuler(new T.Euler(maul?-Math.PI/2+.081:0,maul?-.37:.56,maul?0:Math.PI/2,'YXZ'))
      if(boss)end.setFromEuler(new T.Euler(this.actor.name==='butcher'?-Math.PI/2:0,side==='R'?-.68:.58,this.actor.name==='butcher'?0:Math.PI*.5,'YXZ'))
      let ground=0
      for(const child of obj.children){
        const attr=child.geometry.attributes.position
        for(let i=0;i<attr.count;i++){
          v.fromBufferAttribute(attr,i).sub(center).applyQuaternion(end)
          ground=Math.max(ground,.007-v.y)
        }
      }
      rest={end,ground}
      toolRests.set(skin.geometry,rest)
    }
    const {end,ground}=rest
    const time=Math.sqrt(2*Math.max(.43,obj.position.y-ground)/16)
    node.visible=false;group.add(obj)
    const to=boss?new T.Vector3(side==='R'?-1.13:1.13,ground,.36):new T.Vector3(maul?-1.16:.79,ground,maul?-.58:-.29)
    const gear={obj,from:obj.position.clone(),to,rotation:obj.quaternion.clone(),end,time}
    if(!this.drop)this.drop=gear
    else this.offhand=gear
  }
  settleGear(age,sink){
    if(!this.drop)return
    this.restItem(this.drop,age,sink)
    if(this.offhand)this.restItem(this.offhand,age,sink)
  }
  restItem(item,age,sink){
    const {obj,from,to,rotation,end,time}=item
    if(age>time+.27&&item.settled&&!sink)return
    const t=Math.min(age/time,1),u=Math.min(Math.max(0,age-time)/.27,1)
    obj.position.lerpVectors(from,to,t*(1.4-.4*t))
    obj.position.y=from.y+(to.y-from.y)*t*t+.093*Math.sin(u*Math.PI)-sink*.72
    obj.quaternion.slerpQuaternions(rotation,end,t*t*(3-2*t))
    obj.rotateZ(.12*Math.sin(u*Math.PI))
    item.settled=u===1
    obj.visible=sink<.94
  }
  restore(){
    // Multiple reactions may affect the same joint in a single frame.
    for(let i=this.offsets.length-1;i>=0;i--){
      const [b,q]=this.offsets[i]
      b.quaternion.copy(q)
    }
    this.offsets.length=0
    this.spine.scale.copy(this.scale)
  }
  bend(name,x,y,z){
    const b=this.actor.joint(name)
    this.offsets.push([b,b.quaternion.clone()])
    // Conjugate each impulse by the animated parent's orientation to respect imported bone rolls.
    // Compose in skeleton space. A rotated bone under the nonuniform Ground
    // scale has a sheared world matrix whose decomposed rotation is inaccurate.
    axis.identity()
    for(let parent=b.parent;parent&&parent!==this.actor.root;parent=parent.parent)axis.premultiply(parent.quaternion)
    axis.invert()
    rot.setFromEuler(new T.Euler(x*rad,y*rad,z*rad,'YXZ')).premultiply(axis).multiply(axis.invert())
    b.quaternion.premultiply(rot)
  }
  sample(p,dt,t){
    const actions=this.actor.actions,a=actions[p.motion]||actions.idle
    if(this.current!==a){
      if(this.old&&this.old!==a)this.old.stop()
      this.old=this.current;this.current=a;this.blend=0
    }
    if(!a.isScheduled())a.play()
    a.paused=true
    a.time=Math.min(.99999,p.phase??(t*.4)%1)*a.getClip().duration
    if(this.old){
      this.blend=Math.min(1,this.blend+dt*16)
      this.old.setEffectiveWeight(1-this.blend)
      if(this.blend>=1){this.old.stop();this.old=null}
    }
    a.setEffectiveWeight(this.old?this.blend:1)
    this.actor.update(0)
    if(p.fuse){
      const swell=1-.99*p.fuse/.81+.09*Math.sin(t*38)
      this.spine.scale.multiply(v.set(1+swell*.33,1+swell*.096,1+swell*.37))
    }
    react(p,this.applyBend)
  }
}
