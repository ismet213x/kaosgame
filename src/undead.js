import * as T from 'three'
import {react,parts} from './hitboxes.js'
const v=new T.Vector3(),rot=new T.Quaternion(),axis=new T.Quaternion()
const rad=Math.PI/180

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
      const nodes=['Skin','Plate','Claw'].map(type=>actor.joint(key+type)).filter(Boolean)
      if(head)nodes.push(actor.joint('EyesAndCore'))
      const joint=actor.joint(key+'Joint')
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
    b.parent.getWorldQuaternion(axis).invert().multiply(this.actor.group.quaternion)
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
