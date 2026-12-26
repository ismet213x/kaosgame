import * as T from 'three'
import {model} from './assets.js'

const cache=new Map()
const point=bone=>bone.getWorldPosition(new T.Vector3())
const forward=new T.Vector3(0,0,1)

// Bake the selected survivor's grip once. Keep the original UVs and shared PBR
// materials, with only a wrist and forearm to animate during play.
function extract(character,side,grip){
  const actor=model(character),palm=actor.getObjectByName('Palm'+side)
  const wrist=point(palm),elbow=point(palm.parent)
  const joint=name=>palm.children.find(b=>b.name.endsWith(name+'1'))
  const z=elbow.sub(wrist).normalize()
  const y=point(joint('Index')).sub(point(joint('Ring')))
  const x=new T.Vector3().crossVectors(y,z).normalize()
  y.crossVectors(z,x)
  const basis=new T.Matrix4().makeBasis(x,y,z)
  const sign=side==='R'?1:-1
  const size=character==='kor'?1.04:character==='ada'?1.08:1.12
  const local=basis.clone().setPosition(wrist).invert()
  // Align the phalanges around the existing weapon grip in wrist coordinates.
  for(const digit of palm.children){
    if(!/1$/.test(digit.name))continue
    const thumb=digit.name.includes('Thumb')
    const directions=grip==='trigger'&&digit.name.includes('Index')?
      [[-.46,0,-1],[-1,-.06,-.24],[-.53,-.12,.91]]:
      thumb?[[-.72,.26,-.77],[-.31,-.66,-.69],[.1,-1,-.1]]:
      grip==='support'?[[-.66,0,-.8],[-1,0,.08],[-.62,0,1]]:
      [[-1,0,-.18],[-.15,0,1],[1,0,.42]]
    let bone=digit
    for(const [a,b,c] of directions){
      const next=bone.children[0]
      const dir=next?point(next).sub(point(bone)).normalize():new T.Vector3(0,1,0).transformDirection(bone.matrixWorld)
      const target=new T.Vector3(sign*a,b,c).transformDirection(basis)
      const turn=new T.Quaternion().setFromUnitVectors(dir,target)
      const parent=bone.parent.getWorldQuaternion(new T.Quaternion())
      bone.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent))
      if(!next)break
      bone=next
    }
  }
  actor.updateMatrixWorld(true)
  const parts=[]
  const armBones=new Set()
  actor.getObjectByName('Arm'+side).traverse(b=>armBones.add(b))
  actor.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return
    const g=mesh.geometry,{skinIndex,uv,color}=g.attributes
    const belongs=mesh.skeleton.bones.map(b=>armBones.has(b))
    const vertices=[],positions=[],coords=[],colors=[],weights=[],bones=[],indices=[]
    for(let i=0;i<skinIndex.count;i++){
      if(!belongs[skinIndex.getX(i)])continue
      const v=mesh.getVertexPosition(i,new T.Vector3()).applyMatrix4(mesh.matrixWorld).applyMatrix4(local)
      if(v.z>.34)continue
      vertices[i]=positions.length/3
      const blend=T.MathUtils.smoothstep(v.z,-.036,.072)
      const width=size*(character==='kor'?1.09+.23*blend:1+.09*blend)
      positions.push(v.x*width,v.y*width,v.z*(v.z>0?1:character==='kor'?.86:size))
      coords.push(uv.getX(i),uv.getY(i))
      if(color)colors.push(color.getX(i),color.getY(i),color.getZ(i))
      bones.push(0,1,2,0)
      weights.push(Math.max(0,1-2*blend),1-Math.abs(2*blend-1),Math.max(0,2*blend-1),0)
    }
    if(!positions.length)return
    for(let i=0;i<g.index.count;i+=3){
      const a=vertices[g.index.getX(i)],b=vertices[g.index.getX(i+1)],c=vertices[g.index.getX(i+2)]
      if(a!=null&&b!=null&&c!=null)indices.push(a,b,c)
    }
    if(!indices.length)return
    const geometry=new T.BufferGeometry()
    geometry.setIndex(indices)
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    geometry.setAttribute('uv',new T.Float32BufferAttribute(coords,2))
    if(color)geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(bones,4))
    geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
    geometry.computeVertexNormals()
    parts.push({geometry,material:mesh.material})
  })
  return parts
}

export function viewArm(character,side,hand,grip='closed'){
  const key=character+side+grip
  if(!cache.has(key))cache.set(key,extract(character,side,grip))
  const palm=new T.Bone(),wrist=new T.Bone(),fore=new T.Bone()
  palm.add(wrist,fore)
  const skin=new T.Skeleton([palm,wrist,fore])
  hand.clear()
  hand.add(palm)
  for(const {geometry,material} of cache.get(key)){
    const mesh=new T.SkinnedMesh(geometry,material)
    mesh.bind(skin,new T.Matrix4())
    mesh.frustumCulled=false
    palm.add(mesh)
  }
  palm.position.set((side==='R'?1:-1)*(grip==='support'?.034:.023),-.004,.061)
  const aim=new T.Vector3(),bend=new T.Quaternion()
  return {
    grip,
    follow(root,sign,round=false){
      // Turn the grip around the handle first. Share the remaining bend
      // between the palm and wrist instead of folding the arm back on itself.
      aim.set(sign*.32,-.49,.045)
      hand.worldToLocal(root.localToWorld(aim)).normalize()
      if(round){
        const yaw=Math.atan2(aim.x,aim.z)
        const turn=T.MathUtils.clamp(yaw,-1.23,1.23)
        hand.rotateY(turn)
        aim.applyAxisAngle(up,-turn)
      }
      const angle=forward.angleTo(aim)
      if(angle>.64){
        bend.setFromUnitVectors(forward,aim)
        hand.quaternion.multiply(bend.slerp(identity,Math.max(.14,.64/angle)))
      }
      aim.set(sign*.32,-.49,.045)
      palm.worldToLocal(root.localToWorld(aim))
      fore.scale.z=T.MathUtils.clamp(aim.length()/.31,1,2.6)
      fore.quaternion.setFromUnitVectors(forward,aim.normalize())
      wrist.quaternion.identity().slerp(fore.quaternion,.5)
      wrist.scale.z=(1+fore.scale.z)/2
    },
    dispose:()=>skin.dispose()
  }
}
const up=new T.Vector3(0,1,0),identity=new T.Quaternion()
