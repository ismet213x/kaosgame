import * as T from 'three'
import {Rig,sprite} from './assets.js'
import {viewArm} from './view-arms.js'
import {ViewLegs,kickPhase} from './pose.js'
import {INSPECT,prone,landing} from './locomotion.js'
import {weapons} from './weapons.js'
import {clamp} from './physics.js'

const {damp,lerp,smoothstep}=T.MathUtils
// Attachments in metres relative to the animated weapon pivot, +Y up, -Z muzzle.
const grips={
  pistol:[0,-.009,0,-.17,.118], heavy:[0,-.009,0,-.17,.124],
  uzi:[0,-.01,0,-.14,.141,.16,.032],
  shotgun:[0,-.009,0,-.18,.139,.342,.018],
  ak:[0,-.009,0,-.18,.139,.338,.057],
  sniper:[0,-.009,0,-.18,.192,.385,.04],
  sledge:[0,-.062,0,0,0,0,.246],katana:[0,-.067,0,0,0,0,.083],
  hammer:[0,-.021,0,0],bat:[0,-.029,0,0], fists:[0,0,0,0]
}
export class Hands {
  constructor(character){
    this.character=character
    this.root=new T.Group()
    this.right=new T.Group();this.left=new T.Group()
    this.legs=new ViewLegs(character)
    this.shield=new Rig('shield')
    this.shield.root.position.set(-.119,-.372,-.43)
    this.shield.root.scale.setScalar(.83)
    this.root.add(this.left,this.shield.root,this.legs.root)
    this.flash=sprite(0xffae38,.36,.4)
    this.target=new T.Vector3();this.rotation=new T.Quaternion();this.angle=new T.Euler()
    this.aim=this.fire=this.sprint=this.freeze=this.inspection=0
    this.swayX=this.swayY=this.recoil=this.speed=this.impact=0
    this.nextSide=1
  }
  equip(id){
    this.id=id;this.w=weapons[id]
    this.spent?.removeFromParent()
    this.spent=null;this.oldReload=0
    this.gun?.root.removeFromParent()
    this.gun=new Rig(id);this.root.add(this.gun.root)
    this.motion=this.gun.joint('Motion')
    this.mag=this.gun.joint('Magazine');this.slide=this.gun.joint('Slide')
    this.grip=grips[id]
    const right=this.w.mag?'trigger':'closed'
    const left=this.w.mag&&this.grip.length>5?'support':'closed'
    if(this.armR?.grip!==right){
      this.armR?.dispose();this.armR=viewArm(this.character,'R',this.right,right)
    }
    if(this.armL?.grip!==left){
      this.armL?.dispose();this.armL=viewArm(this.character,'L',this.left,left)
    }
    if(id==='fists')this.gun.joint('Motion_detail').visible=false
    this.motion.add(this.right)
    this.right.position.fromArray(this.grip)
    this.right.rotation.set(this.grip[3],0,0)
    this.gun.joint('Muzzle')?.add(this.flash)
    this.draw=this.w.mag?.36:.29;this.charge=this.draw
    this.fire=this.aim=this.recoil=this.speed=this.inspection=this.freeze=0
    this.punchSide=1
  }
  event(e){
    if(e.weapon==='kick'||e.weapon==='dropkick'){
      this.gun.actions.reload?.stop()
    }else if(e.type==='shoot'||e.type==='swing'){
      if(e.weapon!==this.id)return
      this.gun.play('attack',Math.min(e.period,e.type==='shoot'?.29:1))
      this.sprint=0
      if(e.type==='shoot'){
        this.speed+=this.w.kick*.87
        this.fire=.062
        this.flash.material.rotation=Math.random()*Math.PI
      }else if(this.id==='fists'){
        this.punchSide=this.nextSide;this.nextSide*=-1
      }
    }else if(e.type==='reload'&&this.w.mag){
      this.gun.actions.attack.stop()
      this.gun.play('reload',e.period)
    }else if(e.type==='block')this.shield.play('block',.16,true)
  }
  animate(p,dt){
    // Sample the server clock so inspection and reload stay in phase after a slow frame.
    const {inspect,reload}=this.gun.actions
    if(p.inspect){
      if(!this.inspection){inspect.reset().play();inspect.paused=true}
      inspect.time=(1-p.inspect/INSPECT)*inspect.getClip().duration
      this.inspection=1
    }else this.inspection=Math.max(0,this.inspection-dt*17)
    if(this.inspection)inspect.setEffectiveWeight(this.inspection)
    else inspect.stop()
    if(reload){
      if(p.reload){
        if(!reload.isScheduled())reload.reset().play()
        reload.paused=true;reload.time=(1-p.reload/this.w.reload)*reload.getClip().duration
      }else reload.stop()
    }
    const stop=Math.min(this.freeze,dt)
    this.freeze-=stop
    this.gun.update(dt-stop*.89)
    if(this.mag)this.magazines(p.reload,dt)
    if(!p.block)this.shield.actions.block.stop()
    this.shield.update(dt)
  }
  magazines(remaining,dt){
    // Once clear of the magwell the old magazine keeps falling independently.
    // The incoming one follows the support hand back up to the receiver.
    const u=remaining?1-remaining/this.w.reload:0
    if(this.oldReload<.285&&u>=.285&&u<.46){
      this.spent?.removeFromParent()
      this.spent=this.mag.clone()
      this.motion.add(this.spent)
      this.root.attach(this.spent)
      this.fallTime=0
    }
    this.mag.visible=u<.285||u>=.405
    if(this.spent){
      this.fallTime+=dt
      this.spent.position.y-=dt*(.66+9.8*this.fallTime)
      this.spent.position.x+=.29*dt
      this.spent.rotateX(dt*4.4);this.spent.rotateZ(-dt*2.9)
      if(this.fallTime>.41){this.spent.removeFromParent();this.spent=null}
    }
    this.oldReload=u
  }
  update(p,dt,t,look){
    if(p.weapon!==this.id)this.equip(p.weapon)
    const scoped=p.aim&&p.weapon==='sniper',fists=this.id==='fists',gun=!!this.w.mag
    this.aim=damp(this.aim,p.aim?1:0,20,dt)
    this.sprint=damp(this.sprint,p.sprinting&&!p.air&&!p.cd&&!p.reload&&!p.inspect?1:0,13,dt)
    this.charge=Math.max(0,this.charge-dt)
    const draw=smoothstep(this.charge/this.draw,0,1)
    this.fire=Math.max(0,this.fire-dt);this.flash.visible=this.fire>0
    this.flash.material.opacity=this.fire*19
    const lift=kickPhase(p),flat=prone(p),land=landing(p)
    const walk=p.air||p.recover?0:Math.min(1,Math.hypot(p.mx,p.mz)*.22)
    const bob=Math.sin(p.stride)*(.012+.022*this.sprint)*walk+Math.sin(t*2.42)*.005
    const dx=clamp(look.yaw-(this.oldYaw??look.yaw),-.16,.16)
    const dy=clamp(look.pitch-(this.oldPitch??look.pitch),-.16,.16)
    this.oldYaw=look.yaw;this.oldPitch=look.pitch
    this.swayX=clamp(this.swayX*Math.exp(-dt*13)+dx*.31,-.057,.057)
    this.swayY=clamp(this.swayY*Math.exp(-dt*13)-dy*.29,-.047,.047)
    for(let left=dt;left>0;left-=1/120){
      const h=Math.min(left,1/120)
      this.speed+=(-this.recoil*540-this.speed*28)*h
      this.recoil+=this.speed*h
    }
    this.impact*=Math.exp(-dt*22)
    const freedom=(1-this.aim*.94)*(1-.38*p.duck)
    const recoil=this.recoil*(1-.32*p.duck)
    this.root.position.set((Math.sin(p.stride*.5)*(.018+.018*this.sprint)*walk+this.swayX)*freedom,
       (bob+this.swayY)*freedom-this.impact*.26-.061*land+(p.air?clamp(p.vy,-6,6)*-.004:0),recoil+this.impact)
    this.root.rotation.set(recoil*.72-.09*land,this.swayX*freedom,-1.43*this.swayX*freedom+.05*lift)
    this.legs.update(p)
    this.shield.root.visible=p.block>0
    const side=this.punchSide,narrow=Math.min(1,innerWidth/innerHeight*.91)
    const x=(fists?.177:gun?.151:.215)*narrow,y=fists?-.132:gun?-.217:-.194
    const z=fists?-.354:gun?-.422:-.416
    const r=this.gun.root
    r.visible=!scoped&&flat<.93
    r.scale.x=this.left.scale.x=side
    const stance=this.sprint
    r.position.set(side*(x*(1-this.aim)+lift*.14+flat*.28+draw*.042-stance*.067),
       lerp(y,-(this.grip[4]||0),this.aim)-draw*.255-(p.block?.19:0)-lift*.095-stance*.065-flat*.29,
       z+this.aim*.025+lift*.044+draw*.042)
    r.rotation.set((gun?0:fists?.105:this.id==='hammer'?-.26:this.id==='sledge'?-.78:-.58)-.58*draw-.44*stance,
      ((fists?.1:0)+stance*.53+draw*.23)*side,((fists?.67:gun?0:this.id==='katana'?.29:.07)-draw*.56-stance*.56)*side+lift*.31)
    this.animate(p,dt)
    this.left.visible=!p.block&&!scoped&&flat<.94
    if(this.left.visible)this.support(p,side,narrow,lift,flat,draw)
    this.right.rotation.set(this.grip[3],0,0)
    if(r.visible)this.armR.follow(this.root,side,!gun&&!fists)
    if(this.left.visible)this.armL.follow(this.root,-side,!gun&&this.grip.length>5)
  }
  support(p,side,narrow,lift,flat,draw){
    const hand=this.left,fists=this.id==='fists',gun=!!this.w.mag
    hand.position.set(side*((fists?-.177:-.19)*narrow-.128*lift-.21*flat),
      (fists?-.144:-.217)-.08*lift-.21*flat-.17*draw-.043*this.sprint,-.37)
    hand.rotation.set(.16,-.26*side,((fists?-.74:-.38)-lift*.31)*side)
    if(!gun&&this.grip.length<6)return
    const point=this.target
    let bone=this.motion
    let pitch=0,yaw=-.23,roll=-.38
    if(!gun){
      point.set(-.003,this.grip[6],0);roll=-.02
    }else if(this.grip.length>5){
      point.set(-.002,this.grip[6],-this.grip[5]);pitch=.44;roll=-.78
    }else{
      point.set(-.039,-.032,.023);pitch=-.13;roll=-.12
    }
    if(p.reload){
      const u=1-p.reload/this.w.reload
      const mix=smoothstep(u,0,.16)*(1-smoothstep(u,.87,1))
      const rack=smoothstep(u,.65,.76)
      const long=['shotgun','ak','sniper'].includes(this.id)
      const magPoint=new T.Vector3(-.012,long?-.071:this.id==='uzi'?-.129:-.083,long?-.15:.012)
      this.motion.worldToLocal(this.mag.localToWorld(magPoint))
      const latch=new T.Vector3(-.033,.084,long?-.045:.018)
      this.motion.worldToLocal(this.slide.localToWorld(latch))
      point.lerp(magPoint.lerp(latch,rack),mix)
      point.x-=.072*Math.sin(Math.PI*rack)
      pitch=lerp(pitch,-.12,mix);roll=lerp(roll,-.21,mix)
    }
    // Follow moving grip sockets in the same frame as the animation mixer.
    this.root.worldToLocal(bone.localToWorld(point))
    this.root.getWorldQuaternion(this.rotation).invert()
    this.rotation.multiply(bone.getWorldQuaternion(new T.Quaternion()))
    this.rotation.multiply(new T.Quaternion().setFromEuler(this.angle.set(pitch,yaw,roll)))
    const examine=p.inspect?Math.sin(Math.PI*p.inspect/INSPECT):0
    const follow=(1-smoothstep(examine,0,.56))*(1-flat)
    hand.position.lerp(point,follow);hand.quaternion.slerp(this.rotation,follow)
  }
  dispose(){
    this.armL?.dispose();this.armR?.dispose();this.legs.dispose()
    this.flash.material.dispose();this.root.removeFromParent()
  }
}
