import {Match,characters} from './simulation.js'
import {STEP} from './physics.js'
import {AudioFX} from './audio.js'
import {Input} from './input.js'
import {Network} from './network.js'
import {preload} from './assets.js'
import {Renderer} from './renderer.js'
import { $,button,page,header,footer,icon,heroes,settings,shop,modal,controls,lobby,toast,hud,teamName } from './ui.js'

const config={sensitivity:1,volume:.56,quality:1,character:null,muted:false}
try{Object.assign(config,JSON.parse(localStorage.kaos||'{}'))}catch{}
function save(){try{localStorage.kaos=JSON.stringify(config)}catch{}}
const select=()=>config.character||characters[Math.floor(Math.random()*3)]
const sound=new AudioFX(config.muted?0:config.volume)
const input=new Input($('world'),command,menu,config)
const net=new Network(message)
let view='home',overlay='',focus=config.character||'kor',room=null,local=null,me='self',state=null
let graphics=null,buffer=[],acc=0,last=0,lastSent=0,rotation=0,shopCash=0,loading=null
const titles={home:'Ana Menü',solo:'Tek Başına Oyna',friends:'Arkadaşlarınla Oyna',characters:'Karakter',lobby:'Grup',join:'Gruba Katıl'}
$('ingame').innerHTML=icon('settings')
for(let i=0;i<46;i++){
  const spark=document.createElement('i')
  spark.style.cssText='bottom:'+Math.random()*35+'%;left:'+Math.random()*95+'%;animation-delay:-'+Math.random()*9+'s;animation-duration:'+(5+Math.random()*6)+'s'
  $('sparks').append(spark)
}
function show(target){
  view=target
  const stage=view==='lobby'||view==='characters',game=view==='game'
  $('world').hidden=!game&&!stage;$('cover').hidden=$('sparks').hidden=game||stage
  if(!game)$('world').classList.remove('critical')
  $('screen').hidden=game;$('hud').hidden=!game
  $('screen').className=stage?'stage':''
  $('screen').innerHTML=game?'':header(titles[view],config.muted||!config.volume)+(view==='lobby'?lobby(room):page(view,focus))+footer(view==='home')
  if(view==='join')$('code').focus()
}
function popup(name='',html=''){
  overlay=name;$('overlay').hidden=!name;$('overlay').innerHTML=html
  input.sync(!!name)
  if(name&&view==='game'&&!local)net.send({type:'input',input:input.read()})

}
function menu(action){
  if(overlay==='end'||overlay==='loading')return
  if(overlay){popup();return}
  if(action==='shop'){
    if(state?.phase!=='break'){toast('Mağaza dalga arasında açılır.');return}
    const p=state.players.find(a=>a.id===me)
    shopCash=p.cash;popup('shop',shop(p,state.time))
  }else popup('settings',settings(config,view==='game'))
}
async function ready(){
  if(graphics)return true
  if(loading)return loading
  popup('loading','<article><small>Kaos Ortamı</small><h3 id="loading">Arena hazırlanıyor</h3></article>')
  loading=(async()=>{
    try{
      await preload((n,total)=>{$('loading').textContent='Yükleniyor  %'+Math.round(n*100/total)})
      graphics=new Renderer($('world'),config.quality)
      return true
    }catch(error){
      console.error(error);toast('Arena yüklenemedi. WebGL 2 ve sunucu bağlantısını kontrol et.');return false
    }finally{popup();loading=null}
  })()
  return loading
}
function quit(){
  input.entering=false;input.active=false;net.close();room=local=state=null;buffer=[];graphics?.reset()
  popup();show('home')
  if(document.pointerLockElement)document.exitPointerLock()
}
function begin(s){
  state=s;acc=0;last=performance.now();graphics.reset();$('toast').hidden=true
  const spawn=s.players.find(p=>p.id===me)
  input.look={yaw:spawn.yaw,pitch:spawn.pitch??0}
  input.entering=false;input.active=true;show('game');popup()
}
function command(cmd,arg){
  if(view!=='game'||!input.active||overlay&&cmd!=='buy')return
  const data=input.read()
  if(local){
    local.input(me,data);local.command(me,cmd,arg)
  }else{net.send({type:'input',input:data});net.send({type:'cmd',cmd,arg})}
}
function message(m){
  if(m.type==='lobby'){
    room=m;me=m.id
    if(view!=='game')show('lobby')
  }else if(m.type==='start'){local=null;begin(m.state)}
  else if(m.type==='state'){buffer.push(...m.events)}
  else if(m.type==='disconnect'){quit();toast('Sunucuyla bağlantı kesildi.')}
  else if(m.type==='error'){input.entering=false;input.sync(false);toast(m.message)}
}
async function action(key){
  const [op,arg]=key.split('-')
  if(op==='quit'){quit();return}
  if(op==='resume'){popup();return}
  if(op==='settings'||op==='shop'){menu(op);return}
  if(op==='controls'){popup('controls',controls());return}
  if(op==='back'){
    if(view==='lobby'){net.close();room=null;graphics?.reset();show('friends')}
    else{graphics?.reset();show(view==='join'?'friends':'home')}
    return
  }
  if(op==='full'){
    try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
    catch{toast('Tam ekran bu tarayıcıda kullanılamıyor.')}
    return
  }
  if(op==='mute'){
    config.muted=!config.muted
    if(!config.volume){config.muted=false;config.volume=.56}
    sound.level(config.muted?0:config.volume);save()
    document.querySelector('[data-action="mute"]').innerHTML=icon(config.muted?'muted':'sound')
    return
  }
  if(op==='quality'){
    config.quality=Number(arg);graphics?.resize(config.quality);save()
    popup('settings',settings(config,view==='game'));return
  }
  if(op==='buy'){command('buy',arg);return}
  if(op==='characters'){
    if(!await ready())return
    focus=config.character||'kor';rotation=0;show(op);return
  }
  if(op==='char'){focus=arg;show('characters');return}
  if(op==='select'){
    config.character=focus;save();graphics.reset();show('home')
    toast(heroes[focus][0]+' seçildi.');return
  }
  if(op==='play'){
    if(!await ready()){input.entering=false;input.sync(false);$('world').hidden=true;return}
    me='self';local=new Match([{id:me,character:select()}]);begin(local.snapshot());return
  }
  if(op==='create'||op==='connect'){
    const code=$('code')?.value
    if(op==='connect'&&!/^[0-9]{6}$/.test(code)){toast('6 haneli grup kodu gir.');return}
    if(!await ready())return
    net.connect({type:op==='create'?'create':'join',character:select(),code});return
  }
  if(['team','mode','start'].includes(op)){net.send({type:op,team:Number(arg),mode:arg});return}
  if(['solo','friends','join'].includes(op))show(op)
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-action]')
  if(!b||b.disabled)return
  e.preventDefault()
  if(b.dataset.action==='play'||b.dataset.action==='start')input.prepare()
  sound.unlock();sound.play('click')
  action(b.dataset.action)
})
document.addEventListener('submit',e=>{e.preventDefault();if(e.target.id==='join')action('connect')})
document.addEventListener('input',e=>{
  const el=e.target
  if(el.id==='code'){el.value=el.value.replace(/\D/g,'');return}
  if(el.id==='sensitivity'){$('sv').value=(+el.value).toFixed(2);config.sensitivity=+el.value}
  if(el.id==='volume'){
    $('vv').value='% '+el.value;config.volume=el.value/100;config.muted=false;sound.level(config.volume)
    const b=document.querySelector('[data-action="mute"]')
    if(b)b.innerHTML=icon(config.volume?'sound':'muted')
  }
  save()
})
document.addEventListener('keydown',e=>{
  if(e.code==='Escape'&&view!=='game'&&overlay!=='loading'){
    if(overlay)popup()
    else if(view!=='home')action('back')
  }
})
window.addEventListener('resize',()=>graphics?.resize(config.quality))
$('world').addEventListener('pointermove',e=>{if(view==='characters'&&e.buttons)rotation+=e.movementX*.014})
function end(p){
  input.active=false
  const vs=state.mode==='vs'
  const title=vs?(state.result===-1?'Berabere':teamName(state.result)+' kazandı'):state.result?'Arena temizlendi':'Oyun bitti'
  popup('end',modal(title,`<p>${vs?'9 Tur · '+state.score.join(' – '):'Dalga '+state.wave+' / 50'} &nbsp; · &nbsp; ${p.kills} Leş</p>
    ${local?button('play','Tekrar Oyna','play',true):''}<button data-action="quit" class="exit">Ana menüye dön</button>`).replace('data-action="resume"','data-action="quit"'))
}
function update(now){
  requestAnimationFrame(update)
  const dt=Math.min(.25,(now-last)*.001);last=now
  if(!graphics)return
  if(view==='characters')graphics.preview([{id:'hero',character:focus}],false,dt,rotation)
  if(view==='lobby')graphics.preview(room.players,true,dt)
  if(view!=='game'||overlay==='end'||(local&&overlay==='settings'))return
  if(input.fallback)input.turnWithKeys(dt)
  if(local){
    acc+=dt
    local.input(me,input.read())
    while(acc>=STEP){local.step();acc-=STEP}
    state=local.snapshot()
    buffer.push(...local.events.splice(0))
  }else{
    if(now-lastSent>25){net.send({type:'input',input:input.read()});lastSent=now}
    state=net.sample(me,input.look)
  }
  const p=state?.players.find(q=>q.id===me)
  if(!p)return
  input.zoom=p.aim?(p.weapon==='sniper'?.21:.61):1
  if(overlay==='shop'){
    if(state.phase!=='break')popup()
    else{
      if(shopCash!==p.cash){shopCash=p.cash;$('overlay').innerHTML=shop(p,state.time)}
      $('clock').textContent=Math.ceil(state.time)+' sn'
    }
  }
  sound.frame(state,p,input.look,buffer)
  graphics.match(state,me,buffer,dt,input.look);hud(state,p,buffer);buffer.length=0
  if(state.phase==='over')end(p)
}
show('home');requestAnimationFrame(update)
