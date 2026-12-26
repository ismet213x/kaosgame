import {bosses} from './bosses.js'
import {strains} from './zombies.js'
// All sound is synthesized locally. Short filtered noise bursts, pitch envelopes and metal resonances.
export class AudioFX{
  constructor(volume){this.volume=volume;this.active=new Set();this.nextPulse=0;this.nextLava=0}
  unlock(){
    if(!this.ctx){
      const c=this.ctx=new AudioContext()
      this.bus=c.createGain();this.bus.gain.value=this.volume
      const comp=c.createDynamicsCompressor();this.bus.connect(comp);comp.connect(c.destination)
      // Short stereo reflections, with a pre-delay to keep the direct impact crisp.
      const ir=c.createBuffer(2,Math.floor(c.sampleRate*.76),c.sampleRate)
      for(let ch=0;ch<2;ch++){
        const data=ir.getChannelData(ch)
        for(let i=Math.floor(c.sampleRate*.028);i<data.length;i++)data[i]=(Math.random()*2-1)*(1-i/data.length)**4
      }
      this.reverb=c.createConvolver();this.reverb.buffer=ir
      const wet=c.createGain();wet.gain.value=.17
      this.reverb.connect(wet);wet.connect(this.bus)
      this.buffer=c.createBuffer(1,c.sampleRate*2,c.sampleRate)
      const data=this.buffer.getChannelData(0)
      for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
    }
    if(this.ctx.state==='suspended')this.ctx.resume()
  }
  level(v){this.volume=v;if(this.bus)this.bus.gain.setTargetAtTime(v,this.ctx.currentTime,.02)}
  frame(state,p,look,events){
    if(!this.ctx||!this.volume)return
    const c=this.ctx,l=c.listener,t=c.currentTime,cp=Math.cos(look.pitch)
    const sx=Math.sin(look.yaw),cz=Math.cos(look.yaw)
    l.positionX.value=p.x;l.positionY.value=p.y+p.eye;l.positionZ.value=p.z
    l.forwardX.value=-sx*cp;l.forwardY.value=Math.sin(look.pitch);l.forwardZ.value=-cz*cp
    l.upX.value=sx*Math.sin(look.pitch);l.upY.value=cp;l.upZ.value=cz*Math.sin(look.pitch)
    const find=id=>state.zombies.find(z=>z.id===id)||state.players.find(q=>q.id===id)
    for(const source of this.active){
      const z=find(source.follow)
      if(!z)continue
      source.positionX.value=z.x;source.positionZ.value=z.z;source.positionY.value=z.y+(z.scale||1)*1.25
    }
    let lastVictim
    for(const e of events){
      if(e.type==='trace'||e.type==='sever'||e.type==='round')continue
      if(e.type==='hit'){
        if(lastVictim===e.id&&!e.sever&&!e.fatal)continue
        lastVictim=e.id
      }
      const q=find(e.id),local=e.id===p.id
      const pos=local||e.x==null?null:e.point||{x:e.x,y:e.y??((q?.y||0)+(q?.scale||1)*1.22),z:e.z}
      const gain=e.type==='foot'?(e.duck>.2?.19:e.sprint?.74:.47):e.type==='growl'?.71:1
      this.play(e.type,e.weapon||q?.kind||q?.weapon,gain,pos,e)
    }
    if(t>this.nextPulse&&p.hp>0&&p.hp<25){
      this.nextPulse=t+.53+p.hp*.009
      this.play('pulse','',1-p.hp*.023)
    }
    if(t>this.nextLava){
      this.nextLava=t+1.39
      const a=Math.atan2(p.x,p.z)+.37*Math.sin(t)
      this.play('sizzle','',.84,{x:Math.sin(a)*13.9,y:-1.7,z:Math.cos(a)*13.9})
    }
  }
  play(type,id='',gain=1,pos=null,e={}){

    const c=this.ctx
    if(!c||!this.volume||gain<.015)return
    let out=this.bus,voices=0
    if(pos){
      if(this.active.size>=28&&type!=='blast')return
      out=c.createPanner()
      out.panningModel=this.active.size<12?'HRTF':'equalpower'
      out.distanceModel='inverse';out.refDistance=2.35;out.rolloffFactor=.83
      out.positionX.value=pos.x;out.positionY.value=pos.y;out.positionZ.value=pos.z
      if(['growl','hiss','snarl','lunge'].includes(type))out.follow=e.id
      out.connect(this.bus);out.connect(this.reverb);this.active.add(out)
    }
    const tone=(freq,end,dur,volume,delay=0,wave='sine')=>{
      const t=c.currentTime+delay
      const s=wave==='noise'?c.createBufferSource():c.createOscillator()
      const g=c.createGain()
      let f
      if(wave==='noise'){
        s.buffer=this.buffer
        const b=c.createBiquadFilter();b.type='lowpass';s.connect(b);b.connect(g);f=b.frequency
      }else{s.type=wave;f=s.frequency;s.connect(g)}
      f.setValueAtTime(freq,t);f.exponentialRampToValueAtTime(end,t+dur)
      g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(.0002,volume*gain),t+.004)
      g.gain.exponentialRampToValueAtTime(.0001,t+dur);g.connect(out)
      if(!pos&&type!=='click'&&type!=='pulse')g.connect(this.reverb)
      voices++
      s.onended=()=>{
        g.disconnect();s.disconnect()
        if(!--voices&&pos){out.disconnect();this.active.delete(out)}
      }
      s.start(t,wave==='noise'?Math.random()*.15:0);s.stop(t+dur+.01)
    }
    const noise=(...a)=>tone(...a,'noise')
    const clink=(f,d)=>{tone(f,f*.75,.094,.12,d,'triangle');noise(6300,400,.11,.4,d)}
    if(type==='click'){clink(840,0);tone(269,184,.073,.14)}
    if(type==='wave'||type==='clear'){tone(110,54,.63,.28,0,'triangle');clink(480,.13)}
    if(type==='shoot'){
      const mass={pistol:.82,heavy:1.36,uzi:.61,ak:1.11,shotgun:1.83,sniper:2.24}[id]
      clink(1850,.041);tone(3250,2590,.185,.09,.34+Math.random()*.13,'triangle')
      tone(2770,2480,.115,.052,.57,'triangle')
      noise(11100,376,.21*mass,.96,0)
      tone(197/mass,36,.27*mass,.74)
      noise(1310,87,.52*mass,.51,.037);clink(870/mass,.077*mass)
    }
    if(type==='lava'||type==='sizzle'){noise(7800,670,1.78,type==='lava'?.64:.057,0);noise(330,66,1.8,.29,.05)}
    if(type==='clang'||type==='hit'&&e.kind==='brute'||(type==='hit'&&['katana','hammer','sledge','bat'].includes(id))){
      for(const f of [443,832,1853,2331])tone(f,f*.96,.56,.1)
      noise(6700,470,.32,.58,0)
    }
    if(type==='hit'||type==='death'){
      const weight={dropkick:2.28,kick:1.55,bat:1.12,hammer:1.34,sledge:2,katana:.76}[id]||1
      tone(183/weight,39,.23*weight,.56);noise(1290/weight,127,.16*weight,.68,.008)
    }
    if(type==='hit'&&e.zone==='head'){
      noise(9800,870,.118,.86,0);tone(1580,511,.084,.17,.009,'triangle');noise(3400,151,.16,.55,.032)
    }
    if(type==='hit'&&e.sever){noise(4500,200,.34,.69,0);tone(286,50,.22,.46,.018)}
    if(type==='pulse'){
      tone(84,43,.182,.51);tone(74,38,.215,.43,.159)
    }
    if(type==='foot'||type==='stomp'){
      const heavy=type==='stomp'
      tone(heavy?91:132,heavy?29:52,heavy?.48:.129,heavy?.7:.34)
      noise(heavy?970:1660,135,heavy?.45:.18,.54,.002)
      noise(3750,350,.139,.15,.029)
      if(heavy)clink(362,.059)
    }
    if(type==='challenge'||type==='windup'){
      const pitch=bosses[id]?.voice||54
      const duration=type==='challenge'?1.32:.47
      tone(pitch,pitch*.56,duration,.24,0,'sawtooth')
      tone(pitch*1.97,pitch*.81,duration,.2,.051,'triangle')
      noise(280,1750,duration,.49,0)
      if(id==='phantom'||id==='butcher')clink(739,duration*.39)
    }
    if(type==='surge'||type==='vanquished'||type==='shatter'){
      tone(124,27,.93,.71)
      noise(1230,71,1.01,.57,.02)
      if(type==='vanquished'){tone(214,41,1.75,.19,.13,'sawtooth');clink(420,.74)}
    }
    if(type==='cleave'||type==='rush'){noise(2840,238,.49,.63,0);tone(197,51,.37,.38)}
    if(type==='miasma'||type==='eruption')noise(590,5360,.87,.61,0)
    if(type==='detonate'||type==='volley'){noise(2700,116,.56,.62,0);tone(240,34,.49,.52)}
    if(type==='slam'||type==='bash'){
      const slam=type==='slam'
      tone(slam?137:202,slam?29:59,slam?.56:.21,slam?.94:.57)
      noise(1850,98,slam?.46:.27,.67,0);clink(slam?323:582,.014)
      if(slam)noise(5400,660,.47,.31,.062)
    }
    if(type==='spit'||type==='splash'){
      const hit=type==='splash'
      noise(hit?5400:1740,hit?720:4900,hit?.83:.26,.51,0)
      for(let i=0;i<(hit?7:3);i++)tone(330+Math.random()*180,89,.093,.17,i*.055)
    }
    if(type==='blast'){
      tone(159,24,1.26,1);noise(9100,123,.69,.99,0);noise(1050,57,1.57,.84,.057)
      for(let i=0;i<7;i++)noise(3200,420,.12,.28,.11+i*.087+Math.random()*.035)
    }
    if(type==='hiss'){noise(1260,8700,.84,.71,0);tone(87,280,.79,.11,0,'sawtooth')}
    if(type==='land'){
      tone(104,39,.18,.36);noise(730,96,.2,.44,0);noise(2400,226,.17,.13,.035)
    }
    if(type==='swing'){
      const f=id==='katana'?5900:id==='kick'?1050:1820
      noise(412,f,.29,.47,0)
    }
    if(type==='growl'||type==='snarl'||type==='lunge'||type==='swing'&&strains[id]){
      const f=(strains[id]?.voice||87)*(.92+Math.random()*.16)*(type==='lunge'?1.45:1)
      if(type==='snarl'||type==='lunge')noise(2630,319,.37,.62,0)
      tone(f,f*.57,.68,.078,0,'sawtooth');tone(f*1.04,42,.81,.065,.08,'triangle');noise(570,210,.66,.32,.02)
    }
    if(type==='reload'||type==='swap'||type==='block'){
      clink(1040,0);clink(630,.092)
      if(type==='reload'){
        const speed={heavy:1.21,uzi:1.38,ak:1.67,sniper:1.91,shotgun:1.62}[id]||1
        clink(778/speed,.57*speed);clink(471,.72*speed)
        if(id==='shotgun')for(let i=1;i<5;i++)clink(921,.19*i)
      }
    }
    if(pos&&!voices){out.disconnect();this.active.delete(out)}
  }
}
