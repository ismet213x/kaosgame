import * as T from 'three'
import {model,lighting,sprite,setNight} from './assets.js'
import {LAVA,RADIUS} from './physics.js'
const noise=`
float hash(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*.1031);
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
  mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float fbm(vec2 p){
 float v=0.,a=.54;
 for(int i=0;i<4;i++){v+=noise(p)*a;p=mat2(1.7,1.1,-1.1,1.7)*p+6.8;a*=.48;}
 return v;
}
`
const vertexShader=`varying vec3 pos;varying vec2 tex;
void main(){tex=uv;vec4 w=modelMatrix*vec4(position,1.);pos=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`
const lava=`
vec2 q=stream?vec2(tex.x*4.4,tex.y*3.2+uTime*1.06):pos.xz*.92;
float t=uTime*.17;
float n=fbm(q+vec2(t,.2*t));
float f=fbm(q*1.36+n*2.+vec2(0,-t));
float heat=smoothstep(.15,.78,f+sin(7.*n+t)*.115);
vec3 col=mix(vec3(.038,.002,.001),vec3(1.24,.052,.002),smoothstep(.27,.59,heat));
col=mix(col,vec3(2.36,.62,.026),smoothstep(.65,.99,heat));
col+=vec3(.16,.012,.001)*smoothstep(.43,.56,n);
if(stream)col+=vec3(.22,.011,.001);
gl_FragColor=vec4(col,1.);
`
// Inject the original staggered cutouts into StandardMaterial. The solid
// steel now gets the same PMREM, shadow and local point lights as the rails.
function grate(time){
  const mat=new T.MeshStandardMaterial({color:0x4e5b6d,metalness:.82,roughness:.48,side:T.DoubleSide})
  mat.onBeforeCompile=s=>{
    s.uniforms.uTime=time
    s.vertexShader='varying vec3 gratePos;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      gratePos=(modelMatrix*vec4(transformed,1.)).xyz;
    `)
    s.fragmentShader='varying vec3 gratePos;uniform float uTime;\n'+noise+s.fragmentShader
    s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 v=gratePos.xz;
      vec2 q=v*8.5;
      float lod=smoothstep(.11,.68,length(fwidth(q)));
      q.x+=mod(floor(q.y),2.)*.5;
      vec2 local=fract(q)-.5;
      float hole=length(local);
      if(hole<.309*(1.-lod))discard;
      float lip=(1.-smoothstep(.31,.405,hole))*smoothstep(.27,.34,hole)*(1.-lod);
      float grit=hash(floor(120.*v))*.12+noise(v*23.)*.13+noise(v*3.)*.19;
      float seam=min(abs(fract(v.x*.5)-.5),abs(fract(v.y*.5)-.5));
      float brushed=.5+.5*sin(v.x*.72+v.y*.29);
      diffuseColor.rgb*=(.38+grit+.28*brushed+lip*.36)*(.45+.55*smoothstep(.001,.008,seam));
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(.37+grit*.54-lip*.21,.21,.67);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec2 slope=-local*lip*1.15+(grit-.21)*vec2(.075,.048);
      normal=normalize(normal+mat3(viewMatrix)*vec3(slope.x,0.,slope.y));
    `).replace('#include <lights_fragment_end>',`
      #include <lights_fragment_end>
      // Resolve the distant grate as an average of lit metal and recessed holes.
      reflectedLight.directSpecular*=mix(.58,.25,lod);
      reflectedLight.directDiffuse*=1.-.30*lod;
    `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      float rim=smoothstep(9.5,13.4,length(v));
      float heat=noise(v*3.+uTime*.12)*.46+.32;
      totalEmissiveRadiance+=vec3(.25,.046,.006)*rim*rim;
      totalEmissiveRadiance+=vec3(.112,.018,.001)*lod*heat;
      totalEmissiveRadiance+=vec3(.078,.022,.003)*heat*(.5+.5*sin(v.x*1.6+v.y));
    `)
  }
  return mat
}
function shader(source,time,stream=false){
  return new T.ShaderMaterial({vertexShader,uniforms:{uTime:time,stream:{value:stream}},side:T.DoubleSide,
    fragmentShader:`varying vec3 pos;varying vec2 tex;uniform float uTime;uniform bool stream;
    ${noise}
    void main(){${source}
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`})
}
function repeat(scene,id,n,transform){
  const base=model(id);base.updateMatrixWorld()
  base.traverse(o=>{
    if(!o.isMesh)return
    const mat=o.material
    if(mat.name==='alloy'){
      mat.metalness=.82
      mat.roughness=id==='chain'?.29:.36
      mat.envMapIntensity=1.22
    }
    const batch=new T.InstancedMesh(o.geometry,mat,n)
    for(let i=0;i<n;i++){
      const t=new T.Object3D();transform(t,i*2*Math.PI/n,i);t.updateMatrix()
      batch.setMatrixAt(i,t.matrix.multiply(o.matrixWorld))
    }
    batch.castShadow=batch.receiveShadow=true;scene.add(batch)
  })
}
// Everything here sits beyond the lip. Instance the chipped masonry, iron
// bands and cargo so the number of draw calls is independent of bay count.
function perimeter(scene){
  let seed=1729
  const random=()=>((seed=seed*16807%2147483647)/2147483647)
  const c=document.createElement('canvas');c.width=c.height=256
  const ctx=c.getContext('2d'),img=ctx.createImageData(256,256)
  for(let i=0;i<img.data.length;i+=4){
    const n=130+random()*90
    img.data.set([n,n,n,255],i)
  }
  ctx.putImageData(img,0,0)
  for(let i=0;i<8;i++){
    let x=random()*256,y=random()*220
    ctx.beginPath();ctx.moveTo(x,y)
    for(let j=0;j<11;j++)ctx.lineTo(x+=random()*19-10,y+=random()*10)
    ctx.strokeStyle='#292729';ctx.lineWidth=random()*2.6+.4;ctx.stroke()
  }
  const map=new T.CanvasTexture(c)
  const basalt=new T.MeshStandardMaterial({color:0x414553,map,bumpMap:map,bumpScale:.012,roughnessMap:map})
  const metal=new T.MeshStandardMaterial({color:0x786651,metalness:.81,roughness:.57,bumpMap:map,bumpScale:.006,roughnessMap:map})
  const blocks=[],bands=[],rocks=[],item=new T.Object3D()
  function place(batch,a,r,y,w,h,d,angle=a){
    item.position.set(Math.sin(a)*r,y,Math.cos(a)*r)
    item.rotation.set(0,angle,0);item.scale.set(w,h,d);item.updateMatrix()
    batch.push(item.matrix.clone())
  }
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6+.13
    place(blocks,a,17.6,-1.74,3.8,4.22,2.85)
    const high=2+Math.floor(random()*5)
    for(let j=0;j<high;j++)place(blocks,a+.001*j,18.1,.89+j*1.045,1.13,1.03,1.26,a+random()*.12)
    for(let j=0;j<high;j+=2)place(bands,a,18.1,.54+j*1.045,1.29,.126,1.44)
    const b=a-.06
    place(bands,b,16.9,.84,.91,.92,.91)
    for(const y of [.46,1.2])place(blocks,b,16.9,y,.995,.09,.995)
    for(let j=0;j<14;j++){
      const s=.07+random()*.27
      place(rocks,a+random()*.19-.09,16.3+random()*1.1,.39,s,s*random(),s*1.5,random()*6)
    }
  }
  for(const [batch,geometry,material] of [[blocks,new T.BoxGeometry(),basalt],[bands,new T.BoxGeometry(),metal],[rocks,new T.DodecahedronGeometry(1),basalt]]){
    const mesh=new T.InstancedMesh(geometry,material,batch.length)
    batch.forEach((m,i)=>mesh.setMatrixAt(i,m))
    mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh)
  }
}
export class Arena{
  constructor(gl){
    const scene=this.scene=new T.Scene(),time=this.time={value:0}
    scene.fog=new T.FogExp2(0x272830,.043)
    lighting(scene,true)
    this.environmentTarget=setNight(scene,gl)
    perimeter(scene)
    repeat(scene,'arena',24,(t,a)=>t.rotation.y=a)
    repeat(scene,'foundry',24,(t,a)=>t.rotation.y=a)
    repeat(scene,'chain',12,(t,a,i)=>{
      t.position.set(16*Math.sin(a+.24),i%2?1:-1,16*Math.cos(a+.24));t.rotation.set(.16*Math.cos(a),a,-.18*Math.sin(a))
    })
    const floor=this.floor=new T.Mesh(new T.CircleGeometry(RADIUS,144),grate(time))
    floor.rotation.x=-Math.PI/2;floor.position.y=-.01;floor.receiveShadow=true
    scene.add(floor)
    this.shadowKey=scene.children.find(o=>o.isDirectionalLight&&o.castShadow)
    const pit=new T.Mesh(new T.CircleGeometry(39,96),shader(lava,time))
    pit.rotation.x=-Math.PI/2;pit.position.y=LAVA;scene.add(pit)
    const flow=shader(lava,time,true)
    const lamps=new T.InstancedMesh(new T.PlaneGeometry(.42,.34),new T.MeshBasicMaterial({color:0xd9eeff}),80)
    scene.add(lamps)
    for(let i=0;i<8;i++){
      const a=(i+.5)*Math.PI/4
      const bay=new T.Group();bay.rotation.y=a;scene.add(bay)
      const curtain=new T.Mesh(new T.PlaneGeometry(2.06,6.92,1,1),flow)
      curtain.position.set(0,-.17,20.48);bay.add(curtain)
      const glow=sprite(0xff4d0a,9,10,.61);glow.position.set(0,.7,20.16);bay.add(glow)
      const strip=sprite(0xff711b,8,2,.66);strip.position.set(0,3.4,21);bay.add(strip)
      const board=new T.Mesh(new T.BoxGeometry(3.4,1.36,.43),new T.MeshStandardMaterial({color:0x212733}))
      board.position.set(0,9,20);bay.add(board)
      for(let j=0;j<10;j++){
        const lamp=new T.Object3D()
        lamp.rotation.y=Math.PI;lamp.position.set((j%5-2)*.63,8.71+Math.floor(j/5)*.57,19.77);lamp.updateMatrix();bay.updateMatrix()
        lamps.setMatrixAt(i*10+j,new T.Matrix4().multiplyMatrices(bay.matrix,lamp.matrix))
      }
      const halo=sprite(0xaadbff,10,5,.63);halo.position.set(0,9,19.2);bay.add(halo)
    }
    this.light=new T.PointLight(0xff6924,12,11,1.5);scene.add(this.light)
    const geometry=new T.BufferGeometry()
    const coords=new Float32Array(1150*3)
    for(let i=0;i<coords.length;i+=3){
      const a=Math.random()*Math.PI*2,r=9+Math.random()*13
      coords[i]=r*Math.sin(a);coords[i+1]=Math.random()*16-4;coords[i+2]=r*Math.cos(a)
    }
    geometry.setAttribute('position',new T.BufferAttribute(coords,3))
    this.embers=new T.Points(geometry,new T.PointsMaterial({size:.047,color:0xff6d23,blending:T.AdditiveBlending,transparent:true,depthWrite:false}))
    scene.add(this.embers)
  }
  update(dt,quality){
    this.time.value+=dt
    const arr=this.embers.geometry.attributes.position
    this.embers.visible=quality!==0
    if(quality){
      for(let i=1;i<arr.array.length;i+=3)arr.array[i]=arr.array[i]>12?-4:arr.array[i]+dt*(.58+i%8*.21)
      arr.needsUpdate=true;this.embers.rotation.y+=dt*.024
    }
    const a=this.time.value*.26
    this.light.position.set(10*Math.sin(a),2.6,10*Math.cos(a))
    this.light.intensity=quality?29+4*Math.sin(a*31)+3*Math.cos(a*54):0
    const resolution=quality===2?2048:1024
    const shadow=this.shadowKey.shadow
    if(shadow.mapSize.x!==resolution){
      shadow.map?.dispose();shadow.map=null
      shadow.mapSize.set(resolution,resolution)
    }
  }
}
