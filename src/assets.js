import * as T from 'three'
// Three r180 renamed RGBELoader to HDRLoader. Use its implementation directly.
import {HDRLoader as RGBELoader} from '../vendor/three/examples/jsm/loaders/HDRLoader.js'
import {GLTFLoader} from '../vendor/three/examples/jsm/loaders/GLTFLoader.js'
import {weapons} from './weapons.js'
import {characters} from './simulation.js'
import {bosses} from './bosses.js'
import {strains} from './zombies.js'
const names=['foundry','arena','chain','bones',...Object.keys(strains),...Object.keys(bosses),...characters,
  ...Object.keys(weapons),'shield']
const loader=new GLTFLoader(),cache=new Map()
let nightSky
async function loadNight(){
  const url=new URL('../arena_assets/dikhololo_night_1k.hdr',import.meta.url)
  const hdr=await new RGBELoader().loadAsync(url.href)
  hdr.mapping=T.EquirectangularReflectionMapping
  nightSky=hdr
}
export function setNight(scene,gl){
  if(!nightSky){
    scene.background=new T.Color(0x090d13)
    scene.environment=foundryProbe()
    return
  }
  // Keep the sky sharp. Only the lighting uses roughness-filtered cube levels.
  const pmrem=new T.PMREMGenerator(gl)
  try{
    const target=pmrem.fromEquirectangular(nightSky)
    scene.background=nightSky
    scene.backgroundIntensity=.34
    scene.environment=target.texture
    scene.environmentIntensity=.78
    return target
  }finally{pmrem.dispose()}
}
export async function preload(progress){
  const total=names.length+1
  let done=0
  const loaded=()=>progress?.(++done,total)
  const sky=loadNight().catch(()=>{nightSky=null}).then(loaded)
  await Promise.all([sky,...names.map(async name=>{
    const gltf=await loader.loadAsync('assets/models/'+name+'.glb')
    gltf.scene.traverse(o=>{
      if(o.isMesh){
        if(!gltf.parser.json.skins)o.material.side=T.FrontSide
        if(['Blackened steel','Basalt','Brushed rim','Scoria','cloth','alloy','polish','walnut','polymer','rubber'].includes(o.material.name)){
          const material=o.material
          material.customProgramCacheKey=()=>material.name
          material.onBeforeCompile=shader=>surface(shader,material.name)
        }
      }
    })
    cache.set(name,gltf);loaded()
  })])
}
// SkinnedMesh.clone() retains the source skeleton. Remap each skin to the matching
// cloned joints so two players with the same character animate independently.
export function model(name){
  const gltf=cache.get(name),root=gltf.scene.clone()
  if(!gltf.parser.json.skins)return root
  const links=new Map(),skins=new Map()
  function pair(src,dst){
    links.set(src,dst)
    src.children.forEach((child,i)=>pair(child,dst.children[i]))
  }
  pair(gltf.scene,root)
  for(const [src,dst] of links)if(src.isSkinnedMesh){
    const original=src.skeleton
    if(!skins.has(original)){
      const skeleton=original.clone()
      skeleton.bones=original.bones.map(bone=>links.get(bone))
      skins.set(original,skeleton)
    }
    dst.bind(skins.get(original),src.bindMatrix)
    // The skin can travel well beyond the geometry's static bind-pose bounds.
    dst.frustumCulled=false
  }
  return root
}
export class Rig{
  constructor(name){
    this.root=model(name)
    this.mixer=new T.AnimationMixer(this.root)
    this.actions=Object.fromEntries(cache.get(name).animations.map(c=>[c.name,this.mixer.clipAction(c)]))
  }
  joint(name){return this.root.getObjectByName(name)}
  play(name,seconds,freeze=false){
    const a=this.actions[name]
    if(!a)return
    a.reset().setLoop(T.LoopOnce,1).setDuration(seconds)
    a.clampWhenFinished=freeze;a.play()
    return a
  }
  update(dt){this.mixer.update(dt)}
}
export function glowTexture(){
  const c=document.createElement('canvas');c.width=c.height=128
  const ctx=c.getContext('2d'),g=ctx.createRadialGradient(64,64,0,64,64,64)
  for(const [p,a] of [[0,1],[.14,.8],[.38,.32],[.64,.09],[1,0]])g.addColorStop(p,'rgba(255,255,255,'+a+')')
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128)
  return new T.CanvasTexture(c)
}
export const glow=glowTexture()
export function sprite(color,w,h,alpha=1){
  const s=new T.Sprite(new T.SpriteMaterial({map:glow,color,transparent:true,opacity:alpha,blending:T.AdditiveBlending,depthWrite:false}))
  s.scale.set(w,h,1)
  return s
}
// Object-space grain follows the moving metal, stock and receiver.
function surface(shader,style){
  shader.vertexShader='varying vec3 localP;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlocalP=position;')
  shader.fragmentShader='varying vec3 localP;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec2 grain=vec2(localP.x+localP.y*.81,localP.z+localP.y*.68);
    vec3 cells=fract(floor(localP*680.)*.1031);
    cells+=dot(cells,cells.yzx+33.33);
    float fleck=fract((cells.x+cells.y)*cells.z);
    float thread=sin(grain.x*1100.+grain.y*240.)*sin(grain.y*985.);
    float fine=1.-smoothstep(.0007,.008,length(fwidth(grain)));
    diffuseColor.rgb*=1.+fine*((fleck-.5)*.42+thread*.14);
    diffuseColor.rgb+=vec3(fine*.018*step(.96,fleck));
  `).replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    vec2 line=vec2(localP.y+localP.z,localP.x+.65*localP.z-.35*localP.y);
    float streak=sin(1240.*line.y+2.8*sin(51.*line.x)+sin(780.*line.y));
    float grainMix=sin(455.*line.y+.85*sin(67.*line.x)+2.3*sin(159.*line.y));
    roughnessFactor=clamp(roughnessFactor+.077*(fleck-.5)+.032*grainMix,.12,.96);
    ${style==='walnut'?`
      diffuseColor.rgb*=1.+.21*grainMix+.09*streak+.13*sin(line.y*224.);
      diffuseColor.r*=1.19;
    `:style==='alloy'||style==='polish'?`
      float wear=smoothstep(.945,.997,streak)*smoothstep(.28,.94,grainMix);
      diffuseColor.rgb+=vec3(.075,.083,.091)*wear;
      roughnessFactor-=.09*wear;
    `:''}
  `).replace('#include <normal_fragment_maps>',`
    #include <normal_fragment_maps>
    normal=normalize(normal+fine*vec3(fleck-.5,thread*.45,0.)*.108);
  `)
}
// A compact light probe gives polished bevels a moving reflection of the
// furnace, overhead strips and skylight. Three prefilters it per roughness.
let reflections
export function foundryProbe(){
  if(reflections)return reflections
  const width=256,height=128,texels=new Uint8Array(width*height*4)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const v=y/height,u=x/width
    const ceiling=v>.47&&v<.85?.12:.026
    const panel=(Math.abs(Math.cos(10*Math.PI*u))>.89&&v>.39&&v<.76)||Math.abs(v-.82)<.016
    const cold=ceiling+(panel?.62:0)
    const warm=Math.exp(-(((v-.31)*10)**2))*(.09+.23*Math.cos(u*21)**8)
    texels.set([255*(cold*.76+warm),255*(cold*.86+warm*.31),255*(cold+warm*.06),255],(y*width+x)*4)
  }
  reflections=new T.DataTexture(texels,width,height)
  reflections.mapping=T.EquirectangularReflectionMapping
  reflections.needsUpdate=true
  return reflections
}
export function lighting(scene,shadows=false){
  scene.add(new T.HemisphereLight(0xd1e0ff,0xff5f26,1.32))
  for(const [color,power,x,y,z] of [[0xd3e2ff,2.5,6,9,3],[0xff6321,2.8,-4,3,-6],[0xa2d8ff,1.05,-3,5,4]]){
    const key=new T.DirectionalLight(color,power);key.position.set(x,y,z);scene.add(key)
    if(shadows&&x===6){
      key.position.multiplyScalar(2.5)
      key.castShadow=true
      Object.assign(key.shadow.camera,{left:-16,right:16,top:16,bottom:-16,near:1,far:55})
      key.shadow.camera.updateProjectionMatrix()
      key.shadow.mapSize.set(1536,1536);key.shadow.normalBias=.024;key.shadow.bias=-.00042
    }
  }
}
