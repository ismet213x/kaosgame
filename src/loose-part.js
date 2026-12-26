import * as T from 'three'
import {RADIUS,LAVA,clamp} from './physics.js'

const down=new T.Vector3(0,-1,0),normal=new T.Vector3(),turn=new T.Quaternion()
const foldTime=.115,groundTime=5

// Find support points once in the baked mesh's local space. They let a
// tumbling foot or hand touch the floor before its centre of mass does.
function supports(obj){
  const pts=[],v=new T.Vector3()
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
    if(!i&&!j&&!k)continue
    let best=-Infinity
    const point=new T.Vector3()
    for(const mesh of obj.children){
      const a=mesh.geometry.attributes.position
      for(let n=0;n<a.count;n++){
        v.fromBufferAttribute(a,n).add(mesh.position)
        const d=v.x*i+v.y*j+v.z*k
        if(d>best){point.copy(v);best=d}
      }
    }
    pts.push(point)
  }
  return pts
}

export class LoosePart{
  constructor({obj,pivot,axis},e){
    this.obj=obj
    this.pivot=pivot
    this.offset=obj.position.clone().sub(pivot)
    this.points=supports(obj)
    this.age=0
    this.grounded=null
    const head=e.zone==='head',leg=e.zone.startsWith('leg')
    const side=head?0:e.zone[3]==='L'?1:-1
    const lateral=(pivot.x-e.x)*Math.cos(e.angle)-(pivot.z-e.z)*Math.sin(e.angle)
    const angle=e.angle-(head?0:Math.sign(lateral||side)*.56)
    const power=clamp(e.force*.27,0,4.4)
    const speed=(2.25+power)*(leg?.76:1)
    const forward=new T.Vector3(-Math.sin(angle),0,-Math.cos(angle))
    this.hinge=new T.Vector3().crossVectors(axis,forward)
    if(this.hinge.lengthSq()<.04)this.hinge.set(Math.cos(angle),0,-Math.sin(angle))
    this.hinge.normalize()
    this.bend=head?.53:leg?.84:1.12
    this.vel=forward.multiplyScalar(speed)
    this.vel.y=(leg?3.35:4.32)+power*.34
    this.spin=this.hinge.clone().add(new T.Vector3(.18,side*.49+.16,.32)).normalize()
    this.rate=(leg?7.4:10.4)+power
    // Keep the long axis parallel to the grate and rotate the bent elbow or knee flat.
    const flat=new T.Vector3(Math.cos(angle),0,-Math.sin(angle))
    this.rest=new T.Quaternion().setFromUnitVectors(axis,flat)
    const off=this.offset.clone().applyQuaternion(this.rest)
    const roll=Math.atan2(off.y,off.x*Math.sin(angle)+off.z*Math.cos(angle))
    if(!head)this.rest.premultiply(turn.setFromAxisAngle(flat,roll))
  }
  support(){
    normal.copy(down).applyQuaternion(turn.copy(this.obj.quaternion).invert())
    let r=0
    for(const pt of this.points)r=Math.max(r,normal.dot(pt))
    return r
  }
  step(dt){
    const {obj,vel}=this
    if(this.settled&&this.age+dt-this.grounded<=groundTime-.32){
      this.age+=dt
      return true
    }
    for(let left=dt;left>0;left-=1/90){
      const h=Math.min(left,1/90)
      this.age+=h
      if(this.grounded!==null&&this.age-this.grounded>=groundTime)return false
      if(this.age-h<foldTime){
        // Brief resistance, then snap about the actual skin seam before releasing.
        const t=Math.min(1,this.age/foldTime)
        obj.quaternion.setFromAxisAngle(this.hinge,this.bend*(t*t*(3-2*t)-.18*Math.sin(t*2*Math.PI)))
        obj.position.copy(this.offset).applyQuaternion(obj.quaternion).add(this.pivot)
        continue
      }
      const elapsed=this.grounded===null?0:this.age-this.grounded
      if(!this.settled&&(elapsed<.68||Math.hypot(obj.position.x,obj.position.z)>RADIUS)){
        vel.y-=16.5*h
        obj.position.addScaledVector(vel,h)
        obj.quaternion.premultiply(turn.setFromAxisAngle(this.spin,this.rate*h))
        if(elapsed>0)obj.quaternion.slerp(this.rest,1-Math.exp(-15*h))
        const height=this.support()
        if(obj.position.y<=height&&Math.hypot(obj.position.x,obj.position.z)<RADIUS){
          if(this.grounded===null)this.grounded=this.age
          obj.position.y=height
          vel.y=vel.y<-.95?-vel.y*.31:0
          vel.x*=.72;vel.z*=.72;this.rate*=.57
        }
        if(obj.position.y<LAVA)return false
      }else if(!this.settled){
        obj.quaternion.copy(this.rest)
        // Measure the final contact once using the full surface.
        normal.copy(down).applyQuaternion(turn.copy(obj.quaternion).invert())
        let y=0
        const vertex=new T.Vector3()
        for(const mesh of obj.children){
          const a=mesh.geometry.attributes.position
          for(let i=0;i<a.count;i++)y=Math.max(y,normal.dot(vertex.fromBufferAttribute(a,i).add(mesh.position)))
        }
        obj.position.y=this.height=y
        this.settled=true
      }
      if(elapsed>groundTime-.32){
        const scale=(groundTime-elapsed)/.32
        obj.scale.setScalar(scale)
        obj.position.y=this.height*scale
      }
    }
    return true
  }
}
