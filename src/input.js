import {clamp,PITCH_LIMIT} from './physics.js'
export class Input{
  constructor(canvas,command,menu,settings){
    this.keys=new Set();this.look={yaw:0,pitch:0}
    this.canvas=canvas
    canvas.tabIndex=-1
    this.reset()
    this.active=false
    this.touch=matchMedia('(pointer:coarse)').matches&&!matchMedia('(any-pointer:fine)').matches
    this.pending=this.entering=false
    this.attempt=0
    this.fallback=false
    // A sandboxed preview can explicitly prohibit capture. Avoid repeated
    // security errors on every movement key or shot in that frame.
    const frame=window.frameElement
    this.noCapture=!!(frame?.hasAttribute('sandbox')&&!frame.sandbox?.contains('allow-pointer-lock'))
    this.mouseNotice=document.getElementById('mouse-notice')
    let hadLock=false
    window.addEventListener('keydown',e=>{
      if(e.repeat||!this.active||e.target.tagName==='INPUT')return
      if(e.code==='Escape'){menu('escape');return}
      if(e.code==='KeyB'){menu('shop');return}
      if(this.paused)return
      if(e.code==='ArrowLeft'||e.code==='ArrowRight'){
        if(this.fallback&&!document.pointerLockElement){
          e.preventDefault()
          this.keys.add(e.code)
          // In a webview a short tap may begin and end between frames.
          this.turnWithKeys(1/60)
        }
        return
      }
      if(['Space','ControlLeft','ControlRight','KeyQ','KeyY','KeyR','KeyE'].includes(e.code))e.preventDefault()
      // A guest may enter without a local click. A real gameplay key can
      // also restore capture after a refused request or an automatic shop close.
      if(!this.noCapture&&!this.drag&&!document.pointerLockElement&&e.isTrusted&&
        /^(Key[WASDQYRE]|Space|ShiftLeft|ShiftRight|ControlLeft|ControlRight)$/.test(e.code)){
        this.capture()
      }
      this.keys.add(e.code)
      const cmd={KeyQ:'kick',KeyR:'reload',KeyE:'swap',Space:'jump',KeyY:'inspect'}[e.code]
      if(cmd)command(cmd)
    })
    window.addEventListener('keyup',e=>this.keys.delete(e.code))
    window.addEventListener('blur',()=>{
      this.reset()
      // Chrome can move focus to the permission prompt during capture.
      if(this.active&&!this.paused&&!this.pending)menu('blur')
    })
    document.addEventListener('pointerlockchange',()=>{
      const wasLocked=hadLock
      hadLock=!!document.pointerLockElement
      if(!hadLock&&!wasLocked&&this.pending){this.failed(this.attempt);return}
      this.finishCapture()
      if(hadLock){
        if(!this.entering&&(!this.active||this.paused))document.exitPointerLock()
      }else if(wasLocked&&this.active&&!this.paused){
        this.reset()
        menu('escape')
      }
    })
    document.addEventListener('pointerlockerror',()=>{
      if(this.pending&&!document.pointerLockElement)this.failed(this.attempt)
    })
    // Listen before HUD handlers, but keep real menu and touch buttons interactive.
    const gameplay=e=>this.active&&!this.paused&&
      (document.pointerLockElement||(!e.sourceCapabilities?.firesTouchEvents&&!e.target.closest?.('button,input,select,#overlay')))
    document.addEventListener('contextmenu',e=>{if(gameplay(e))e.preventDefault()},true)
    document.addEventListener('mousedown',e=>{
      if(!gameplay(e))return
      if(this.fallback&&!document.pointerLockElement&&(e.button===2||e.button===1)){
        e.preventDefault()
        this.drag={x:e.clientX,y:e.clientY,button:e.button}
        if(e.button===2)this.alt=true
        return
      }
      if(e.button===1){e.preventDefault();return}
      if(e.button!==0&&e.button!==2)return
      e.preventDefault()
      this.touch=false
      // A guest joining a match may need this gesture for lock. Keep the attack too.
      if(!this.noCapture&&!document.pointerLockElement)this.capture()
      if(e.button===0){this.fire=true;command('fire')}
      if(e.button===2)this.alt=true
    },true)
    document.addEventListener('mouseup',e=>{
      if(e.button===0)this.fire=false
      if(e.button===2)this.alt=false
      if(this.drag?.button===e.button)this.drag=null
    },true)
    const sensitivity=()=>.00215*clamp(Number(settings.sensitivity)||1,.2,3)*(this.zoom||1)
    // Relative mouse travel has no screen coordinates or viewport edge.
    window.addEventListener('mousemove',event=>{
      if(!this.active||this.paused||!document.pointerLockElement)return
      const {movementX,movementY}=event
      if(!Number.isFinite(movementX)||!Number.isFinite(movementY)||
        Math.abs(movementX)>400||Math.abs(movementY)>400)return
      const scale=sensitivity()
      this.look.yaw-=movementX*scale
      this.look.pitch=clamp(this.look.pitch-movementY*scale,-PITCH_LIMIT,PITCH_LIMIT)
    },true)
    // Unlocked webviews only turn during an explicit drag. Each new stroke
    // starts at its own origin so lifting and repositioning cannot undo yaw.
    window.addEventListener('mousemove',e=>{
      const d=this.drag
      if(!d||!this.fallback||document.pointerLockElement||!this.active||this.paused)return
      if(!(e.buttons&(d.button===2?2:4))){this.drag=null;this.alt=false;return}
      const dx=e.clientX-d.x,dy=e.clientY-d.y
      d.x=e.clientX;d.y=e.clientY
      const turn=2*Math.PI/Math.max(260,canvas.clientWidth*.8)
      const scale=sensitivity()*Math.max(1,turn/.00215)
      this.look.yaw-=dx*scale
      this.look.pitch=clamp(this.look.pitch-dy*scale,-PITCH_LIMIT,PITCH_LIMIT)
    },true)
    canvas.addEventListener('click',e=>{
      if(!this.noCapture&&gameplay(e)&&!document.pointerLockElement){this.touch=false;this.capture()}
    })
    document.addEventListener('wheel',e=>{
      if(!gameplay(e))return
      e.preventDefault()
      if((this.nextWheel||0)<performance.now()){command('swap');this.nextWheel=performance.now()+216}
    },{passive:false,capture:true})
    const touches=new Map()
    document.addEventListener('pointerdown',e=>{
      if(e.pointerType==='mouse'&&this.fallback&&gameplay(e)&&(e.button===2||e.button===1)){
        if(canvas.isConnected&&e.target===canvas)canvas.setPointerCapture?.(e.pointerId)
        return
      }
      if(e.pointerType!=='touch'||!this.active||this.paused)return
      const cmd=e.target.dataset.touch
      if(!cmd&&e.target!==canvas)return
      if(cmd==='fire'){this.fire=true;command('fire')}
      else if(cmd==='alt')this.alt=true
      else if(cmd)command(cmd)
      touches.set(e.pointerId,{x:e.clientX,y:e.clientY,cmd:cmd||(e.clientX<innerWidth*.4?'walk':'look')})
    })
    document.addEventListener('pointermove',e=>{
      if(e.pointerType!=='touch')return
      const p=touches.get(e.pointerId)
      if(!p||!this.active||this.paused)return
      const x=e.clientX-p.x,y=e.clientY-p.y
      if(p.cmd==='look'||p.cmd==='fire'){
        const scale=2*sensitivity()
        this.look.yaw-=x*scale
        this.look.pitch=clamp(this.look.pitch-y*scale,-PITCH_LIMIT,PITCH_LIMIT)
        p.x=e.clientX;p.y=e.clientY
      }
      if(p.cmd==='walk'){this.x=clamp(x/43,-1,1);this.z=clamp(-y/43,-1,1)}
    })
    const up=e=>{
      if(e.pointerType==='mouse'&&this.drag){this.drag=null;this.alt=false}
      const p=touches.get(e.pointerId)
      if(p?.cmd==='walk')this.x=this.z=0
      if(p?.cmd==='fire')this.fire=false
      if(p?.cmd==='alt')this.alt=false
      touches.delete(e.pointerId)
    }
    document.addEventListener('pointerup',up);document.addEventListener('pointercancel',up)
  }
  turnWithKeys(dt){
    if(!this.fallback||!this.active||this.paused||document.pointerLockElement)return
    const direction=Number(this.keys.has('ArrowLeft'))-Number(this.keys.has('ArrowRight'))
    if(direction)this.look.yaw+=direction*Math.PI*dt
  }
  finishCapture(){
    clearTimeout(this.timeout)
    this.pending=false
    if(this.drag)this.alt=false
    this.drag=null
    this.fallback=false
    this.keys.delete('ArrowLeft');this.keys.delete('ArrowRight')
    if(this.mouseNotice)this.mouseNotice.hidden=true
  }
  failed(attempt){
    if(attempt!==this.attempt||!this.pending)return
    if(document.pointerLockElement){this.finishCapture();return}
    // A rejected retry must not interrupt a drag or a held arrow.
    this.pending=false
    clearTimeout(this.timeout)
    if(this.entering||this.active&&!this.paused){
      this.fallback=true
      if(this.mouseNotice)this.mouseNotice.hidden=false
    }
  }
  capture(){
    if(this.touch||this.pending||document.pointerLockElement||this.drag)return
    // Start synchronously inside Play / Resume, before loading or a network round trip.
    this.canvas.focus({preventScroll:true})
    const attempt=++this.attempt
    this.pending=true
    if(this.noCapture||!this.canvas.requestPointerLock){
      this.noCapture=true;this.failed(attempt);return
    }
    const fail=error=>{
      if(attempt===this.attempt&&error?.name==='SecurityError'&&window!==window.top)this.noCapture=true
      this.failed(attempt)
    }
    this.timeout=setTimeout(fail,1800)
    try{
      this.canvas.requestPointerLock()?.then(()=>{
        // Chrome can expose the lock before dispatching pointerlockchange.
        if(attempt===this.attempt&&document.pointerLockElement)this.finishCapture()
      },fail)
    }catch(error){fail(error)}
  }
  prepare(){
    this.entering=true
    this.canvas.hidden=false
    this.capture()
  }
  sync(paused){
    this.paused=paused
    this.reset()
    const playing=this.active&&!paused
    document.body.classList.toggle('playing',playing)
    if(playing)this.capture()
    else if(!this.entering){
      this.finishCapture()
      if(document.pointerLockElement)document.exitPointerLock()
    }
  }
  reset(){this.drag=null;this.keys.clear();this.x=this.z=0;this.fire=this.alt=false}
  read(){
    const k=code=>Number(this.keys.has(code))
    return {...this.look,x:this.x+k('KeyD')-k('KeyA'),z:this.z+k('KeyW')-k('KeyS'),
      sprint:!!(k('ShiftLeft')||k('ShiftRight')),crouch:!!(k('ControlLeft')||k('ControlRight')),fire:this.fire,alt:this.alt}
  }
}
