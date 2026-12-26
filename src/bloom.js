import * as T from 'three'

// Extract only high radiance in linear light. Blur at quarter resolution and
// combine before the single exposure/tone mapping pass. HUD stays pixel sharp.
export class Bloom{
  constructor(gl){
    this.gl=gl
    this.supported=gl.extensions.has('EXT_color_buffer_float')
    if(!this.supported)return
    this.scene=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType})
    this.maxSamples=Math.min(4,gl.capabilities.maxSamples)
    this.small=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false})
    this.temp=this.small.clone()
    this.camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
    this.uniforms={source:{value:this.scene.texture},halo:{value:this.small.texture},px:{value:new T.Vector2()}}
    const pass=body=>new T.ShaderMaterial({depthWrite:false,depthTest:false,uniforms:this.uniforms,
      vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:'varying vec2 st;uniform sampler2D source,halo;uniform vec2 px;\n'+body})
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2))
    this.quad.frustumCulled=false
    this.threshold=pass(`
      vec3 hot(vec2 offset){
        vec3 c=texture2D(source,st+px*offset).rgb;
        float peak=max(max(c.r,c.g),c.b);
        return min(c,vec3(6.))*smoothstep(.76,1.82,peak);
      }
      void main(){gl_FragColor=vec4(.25*(hot(vec2(-1.,-1.))+hot(vec2(1.,-1.))+hot(vec2(1.,1.))+hot(vec2(-1.,1.))),1.);}`)
    this.blur=pass(`
      void main(){
        vec3 light=texture2D(halo,st).rgb*.227;
        for(int i=-1;i<=1;i+=2){
          light+=texture2D(halo,st+float(i)*px*1.385).rgb*.316;
          light+=texture2D(halo,st+float(i)*px*3.23).rgb*.0705;
        }
        gl_FragColor=vec4(light,1.);
      }`)
    this.output=pass(`
      void main(){
        gl_FragColor=vec4(texture2D(source,st).rgb+.34*texture2D(halo,st).rgb,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`)
  }
  draw(scene,camera,quality){
    const gl=this.gl
    if(!quality||!this.supported){gl.render(scene,camera);return}
    const w=gl.domElement.width,h=gl.domElement.height
    const samples=quality===2?this.maxSamples:0
    if(this.scene.samples!==samples){this.scene.dispose();this.scene.samples=samples}
    this.scene.setSize(w,h)
    this.small.setSize(Math.ceil(w/4),Math.ceil(h/4))
    this.temp.setSize(this.small.width,this.small.height)
    gl.setRenderTarget(this.scene);gl.clear();gl.render(scene,camera)
    const pass=(material,target,halo,x,y)=>{
      this.uniforms.px.value.set(x,y)
      this.uniforms.halo.value=halo?.texture
      this.quad.material=material;material.uniformsNeedUpdate=true
      gl.setRenderTarget(target);gl.render(this.quad,this.camera)
    }
    pass(this.threshold,this.small,null,1/w,1/h)
    pass(this.blur,this.temp,this.small,1/this.small.width,0)
    pass(this.blur,this.small,this.temp,0,1/this.small.height)
    pass(this.output,null,this.small,0,0)
  }
}
