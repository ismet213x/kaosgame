import * as T from 'three'
import {POOL_RADIUS,POOL_LIFE} from './special-zombies.js'
import {RADIUS} from './physics.js'

// Two shared batches for the whole arena. Age goes into the unused local
// Y scale on the flat pool so even overlapping puddles expire independently.
const plane=new T.PlaneGeometry(2,2).rotateX(-Math.PI/2)
const drop=new T.SphereGeometry(1,10,7)
const toxin=new T.MeshBasicMaterial({color:new T.Color(.96,3.8,.022)})
const liquid=new T.ShaderMaterial({
  transparent:true,depthWrite:false,
  vertexShader:`
    varying vec2 xy;
    varying float age;
    varying vec2 world;
    void main(){
      xy=position.xz;
      age=instanceMatrix[1].y;
      vec4 p=instanceMatrix*vec4(position,1.);
      world=p.xz;
      gl_Position=projectionMatrix*modelViewMatrix*p;
    }`,
  fragmentShader:`
    varying vec2 xy;
    varying vec2 world;
    varying float age;
    void main(){
      float d=length(xy);
      if(d>1.0||length(world)>${RADIUS.toFixed(2)})discard;
      float t=age*6.;
      float theta=atan(xy.y,xy.x);
      float r=d+.035*sin(theta*6.+t*.3)+.018*sin(theta*17.-t*.42);
      float f=sin(world.x*10.+t)*cos(world.y*13.-t*.52);
      float foam=smoothstep(.61,.95,f);
      float rim=1.-smoothstep(.0,.041,abs(r-.89+.02*f));
      float wave=pow(.5+.5*sin(r*25.-t*1.7+f),6.);
      vec3 c=mix(vec3(.015,.18,.002),vec3(.27,.91,.009),.48+.31*f+.2*wave)
            +vec3(.92,1.77,.043)*(rim+foam);
      float a=(1.-smoothstep(.91,1.,r))*(.67+.2*foam+.11*rim);
      gl_FragColor=vec4(c,a*(1.-smoothstep(.8,1.,age)));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
})
const matrix=new T.Matrix4()
export class AcidEffects{
  constructor(scene,batch){
    this.frames=new WeakMap()
    this.pools=batch(scene,plane,liquid,36)
    this.drops=batch(scene,drop,toxin,36*10)
  }
  clear(){this.pools.count=this.drops.count=0}
  bead(x,y,z,r){
    matrix.makeScale(r,r,r).setPosition(x,y,z)
    this.drops.setMatrixAt(this.drops.count++,matrix)
  }
  update(zombies,dt){
    this.clear()
    for(const z of zombies){
      const a=z.acid
      if(!a)continue
      if(!a.pool){
        // Fill the space between 20 Hz snapshots without changing host state.
        // The solo simulation reuses its projectile object and advances age.
        let frame=this.frames.get(a)
        if(!frame){
          frame={age:a.age,extra:0}
          this.frames.set(a,frame)
        }else if(frame.age!==a.age){frame.age=a.age;frame.extra=0}
        else frame.extra=Math.min(.05,frame.extra+dt)
        for(let i=0;i<6;i++){
          const lag=Math.min(a.age,i*.012-frame.extra)
          this.bead(a.x-lag*a.vx,Math.max(.077,a.y-lag*a.vy-4.9*lag*lag),a.z-lag*a.vz,.12-i*.019)
        }
        continue
      }
      const life=a.age/POOL_LIFE
      const r=POOL_RADIUS*(1-.23*Math.exp(-a.age*26))
      matrix.makeScale(r,life,r).setPosition(a.x,a.y,a.z)
      this.pools.setMatrixAt(this.pools.count++,matrix)
      for(let i=0;i<9;i++){
        const t=(a.age*2.65+i*.386)%1
        const d=r*(.12+.67*((i*.62+Math.floor(i*.386+a.age*2.65)*.41)%1))
        const x=a.x+Math.cos(i*2.4)*d,depth=a.z+Math.sin(i*2.4)*d
        if(Math.hypot(x,depth)<=RADIUS)this.bead(x,.02+t*t*.22,depth,.055*(1-t*t)*Math.min(1,(1-life)*6))
      }
    }
    for(const m of [this.drops,this.pools]){
      m.visible=!!m.count
      if(m.visible)m.instanceMatrix.needsUpdate=true
    }
  }
}
