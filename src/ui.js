import {bosses} from './bosses.js'
import {weapons} from './weapons.js'
export const $=id=>document.getElementById(id)
const paths={
 solo:'<circle cx="12" cy="7" r="4.7"/><path d="M2 22v-2a8 7 0 0 1 8-7h4a8 7 0 0 1 8 7v2Z"/>',
 group:'<circle cx="12" cy="7" r="4"/><circle cx="4" cy="9" r="3"/><circle cx="20" cy="9" r="3"/><path d="M5 22v-3a7 7 0 0 1 14 0v3ZM0 19v-2q0-5 6.3-4Q3 15 3.4 19Zm24 0h-3.4q.4-4-2.9-6Q24 12 24 17Z"/>',
 helmet:'<path fill-rule="evenodd" d="M2 12V9Q2 1 12 1t10 8v3h-2l1 7-7 4v-8l5-3V9L12 11 5 9v3l5 3v8l-7-4 1-7Zm9 1h2v10h-2Z"/>',
 settings:'<path fill-rule="evenodd" d="M9 1h6l.7 3 2 .95 2.9-1.04 2.6 4.5-2.2 2.15v2.88l2.2 2.15-2.6 4.5-2.9-1.04-2 .95-.7 3H9l-.7-3-2-.95-2.9 1.04-2.6-4.5L3 13.44v-2.88L.8 8.41l2.6-4.5 2.9 1.04 2-.95ZM12 7.8a4.2 4.2 0 1 0 .01 0Z"/>',
 chevron:'<path d="m3 4 7 8-7 8h4l7-8-7-8zm8 0 7 8-7 8h4l7-8-7-8z"/>',
 sound:'<path d="M2 9v6h4l6 5V4L6 9Z"/><path d="M15 8q4 4 0 8m3-11q7 7 0 14" stroke="currentColor" fill="none" stroke-width="2"/>',
 muted:'<path d="M2 9v6h4l6 5V4L6 9Z"/><path d="m15 9 6 6m-6 0 6-6" stroke="currentColor" stroke-width="2"/>',
 full:'<path stroke="currentColor" stroke-width="2" fill="none" d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
 keyboard:'<g fill="none" stroke="currentColor" stroke-width="1.6"><rect x="1" y="5" rx="2" width="22" height="14"/><path stroke-dasharray="2 2" d="M4 9h17M4 12h17"/><path d="M7 15h10"/></g>',
 back:'<path fill="none" stroke="currentColor" stroke-width="2" d="m11 4-8 8 8 8M3 12h18"/>',
 plus:'<path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z"/>',
 play:'<path d="M5 2v20l16-10Z"/>',
 close:'<path stroke="currentColor" stroke-width="2" d="M5 5l14 14M5 19 19 5"/>',
 crown:'<path d="m1 6 6 4 5-8 5 8 6-4-3 13H4zM4 20h16v2H4z"/>',
 heart:'<path d="M9 1h6v8h8v6h-8v8H9v-8H1V9h8z"/>'
}
export const icon=name=>`<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`
export const button=(action,label,symbol,primary=false)=>`<button data-action="${action}" class="action ${primary?'primary':''}">${icon(symbol)}<span>${label}</span>${icon('chevron')}</button>`
export const square=(action,label,symbol)=>`<button class="square" data-action="${action}" aria-label="${label}" title="${label}">${icon(symbol)}</button>`
export const heroes={kor:['Kor','Horoz Adam','Köz'],ada:['Ada','İz sürücü','Turkuaz'],pars:['Pars','Kıdemli','Kehribar']}
export const modes={coop:'Kaos Arenası',vs:'Karşılaşma'}
export const teamName=i=>i===0?'Turuncu':'Mavi'
export function header(title,muted){
  return `<header><div class="brand"><img src="assets/icon.svg" alt=""> <i></i>${title}</div>
    <div class="tools"><b class="online">${navigator.onLine?'Çevrimiçi':'Yerel'}</b>
    ${square('mute','Ses aç / kapat',muted?'muted':'sound')}${square('full','Tam ekran','full')}</div></header>`
}
export function footer(home){
  return `<footer><button data-action="${home?'controls':'back'}">${icon(home?'keyboard':'back')}${home?'Kontroller':'Geri'}</button>
    <div>V.1.0.0 <i class="bars"></i></div></footer>`
}
// Draw the title at print resolution. The seeded ink erosion keeps the lettering consistent across screens.
async function title(){
  await document.fonts.load('900 280px Display')
  const c=$('title')
  if(!c)return
  const ctx=c.getContext('2d')
  ctx.font='900 280px Display'
  for(const [word,y,h,color] of [['KAOS',0,329,'#f4f2eb'],['ORTAMI',353,230,'#ff6214']]){
    const m=ctx.measureText(word)
    ctx.save();ctx.fillStyle=color
    ctx.transform(1,0,-.135,1,83,0)
    ctx.translate(0,y+h-m.actualBoundingBoxDescent)
    ctx.scale(814/m.width,h/(m.actualBoundingBoxAscent+m.actualBoundingBoxDescent))
    ctx.fillText(word,0,0)
    ctx.restore()
  }
  let seed=9277
  const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
  ctx.globalCompositeOperation='destination-out'
  for(let i=0;i<10080;i++){
    const x=random()*920,y=random()*600
    ctx.globalAlpha=.19+random()*.78
    const s=random()**4*3.8+.33
    ctx.fillRect(x,y,s,s*.83)
    if(i%28===0){
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+random()*68,y-random()*47)
      ctx.lineWidth=random()*2.2;ctx.stroke()
    }
  }
}
export function home(){
  requestAnimationFrame(title)
  return `<section class="home"><h1 aria-label="Kaos Ortamı"><canvas width="920" height="585" id="title"></canvas></h1>
    <nav>${button('solo','Tek Başına Oyna','solo',true)}
    ${button('friends','Arkadaşlarınla Oyna','group')}
    ${button('characters','Karakter','helmet')}${button('settings','Ayarlar','settings')}</nav></section>`
}
export function page(id,focus){
  if(id==='home')return home()
  if(id==='solo')return `<section class="panel"><small>Tek başına oyna &nbsp; / &nbsp; 01</small><h2>Kaos Arenası</h2>
  <p>Her 10 dalgada bir bossla savaş. Kaos Lordu’nu yendiğinde daha güçlü düşmanlarla yeni bir döngü başlar.</p>
  <div class="tags"><b>Sonsuz Dalga</b><b>Hayatta kalma</b></div>${button('play','Oyuna Başla','play',true)}</section>`
  if(id==='friends')return `<section class="panel"><small>Çok oyunculu &nbsp; / &nbsp; 1–5</small><h2>Arkadaşlarınla<br>Oyna</h2><nav>${button('create','Grup Oluştur','plus',true)}${button('join','Gruba Katıl','group')}</nav></section>`
  if(id==='join')return `<section class="panel"><small>Çok oyunculu</small><h2>Gruba Katıl</h2>
  <p>Grup liderinin paylaştığı 6 haneli kodu gir.</p>
  <form id="join"><input id="code" type="text" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="000000" pattern="[0-9]{6}" required aria-label="Grup kodu">${button('connect','Katıl','group',true)}</form></section>`
  if(id==='characters')return `<section class="panel"><small>Karakter seçimi</small><h2>${heroes[focus][0]}</h2>
  <p>${heroes[focus][1]} &nbsp; / &nbsp; ${heroes[focus][2]}</p><div class="choices">${Object.keys(heroes).map(x=>`<button data-action="char-${x}" class="${x===focus?'on':''}">${heroes[x][0]}</button>`).join('')}</div>
  ${button('select','Karakteri Seç','helmet',true)}</section>`
}
export function lobby(r){
  const leader=r.id===r.leader
  const vs=r.mode==='vs'
  const ready=!vs||new Set(r.players.map(p=>p.team)).size===2
  return `<div class="code"><small>Grup kodu</small><strong>${r.code}</strong></div>
  <section class="panel lobby"><small>${leader?'Grup lideri':'Grup üyesi'} &nbsp; / &nbsp; ${r.players.length} / 5</small>
  <h2>Oyun Modu</h2>
  ${Object.entries(modes).map(([k,v])=>`<button class="mode ${r.mode===k?'on':''}" data-action="mode-${k}" ${leader?'':'disabled'}>${v}<b>${k==='coop'?'Sonsuz Dalga':'VS · 9 Tur'}</b></button>`).join('')}
  ${vs?`<div class="teams">${[0,1].map(i=>`<button data-action="team-${i}" class="${r.players.find(p=>p.id===r.id).team===i?'on':''}">${teamName(i)}
  <span>${r.players.filter(p=>p.team===i).map(p=>heroes[p.character][0]+(p.id===r.id?' •':'')).join(', ')||'+'}</span></button>`).join('')}</div>`:''}
  ${leader&&ready?button('start','Maçı Başlat','play',true):`<p>${!ready?'İki takıma da oyuncu gerekiyor.':'Grup lideri bekleniyor…'}</p>`}</section>
  <div class="roster">${[3,1,0,2,4].map(i=>{
    const p=r.players[i]
    return `<div>${p?(i===0?icon('crown'):'')+heroes[p.character][0]+(p.id===r.id?' · Sen':''):'+'}</div>`
  }).join('')}</div>`
}
export const modal=(name,content,extra='')=>`<article class="${extra}"><div class="row"><h3>${name}</h3>${square('resume','Kapat','close')}</div>${content}</article>`
export function settings(s,game){
  return modal('Ayarlar',`
    <label>Fare hassasiyeti <output id="sv">${s.sensitivity.toFixed(2)}</output></label>
    <input type="range" min=".2" max="3" step=".05" value="${s.sensitivity}" id="sensitivity">
    <label>Ses seviyesi <output id="vv">% ${Math.round(s.volume*100)}</output></label>
    <input type="range" min="0" max="100" value="${Math.round(s.volume*100)}" id="volume">
    <label>Grafik kalitesi</label>
    <div class="choices">${['Düşük','Orta','Yüksek'].map((x,i)=>`<button class="${s.quality===i?'on':''}" data-action="quality-${i}">${x}</button>`).join('')}</div>
    ${button('resume',game?'Devam Et':'Tamam','chevron',true)}
    ${game?'<button class="exit" data-action="quit">Ana menüye dön</button>':''}`)
}
export function controls(){
  return modal('Kontroller',Object.entries({
    'W A S D':'Hareket','Shift':'Depar','Space':'Zıpla','Ctrl':'Eğil','Sol tık':'Saldır / Ateş et','Sağ tık':'Nişan al / Kalkan kaldır','Q':'Tekme','Shift + Space + Q':'Havada çift tekme','Y':'Silahı incele','R':'Şarjör değiştir','Tekerlek / E':'Silah değiştir','B':'Mağaza · Dalga arasında','Esc':'Ayarlar / İmleci bırak'
  }).map(([key,action])=>`<div class="binding"><kbd>${key}</kbd>${action}</div>`).join(''))
}
export function shop(p,time){
  return modal('Silah Mağazası',`<div class="row money"><b>${p.cash} ₭</b><span id="clock">${Math.ceil(time)} sn</span></div>
  <div class="catalog">${['melee','ranged'].map(slot=>`<div><small>${slot==='melee'?'Yakın dövüş':'Ateşli silahlar'}</small>
  ${Object.entries(weapons).filter(([,w])=>w.slot===slot).map(([i,w])=>{
    const own=p[slot]===i,lower=w.price<(weapons[p[slot]]?.price||0)
    return `<button data-action="buy-${i}" ${p.cash<w.price||own||lower?'disabled':''}><span>${w.name}<em>${w.damage}${w.pellets>1?' × '+w.pellets:''} hasar · ${w.period.toFixed(2)} sn</em></span><b>${own?'Kuşanıldı':lower?'—':w.price+' ₭'}</b></button>`
  }).join('')}</div>`).join('')}</div>`,'shop')
}
let timeout
export function toast(message){
  clearTimeout(timeout);$('toast').hidden=false;$('toast').textContent=message
  timeout=setTimeout(()=>$('toast').hidden=true,3100)
}
function announce(id,label,ms){
  const node=$(id)
  node.textContent=label
  node.getAnimations().forEach(a=>a.cancel())
  node.animate([{opacity:0,transform:'translate(-50%,10px) scale(.9)'},
    {opacity:1,transform:'translate(-50%,0) scale(1)',offset:.13},
    {opacity:1,transform:'translate(-50%,0)',offset:.71},
    {opacity:0,transform:'translate(-50%,-10px)'}],ms)
}
const abilities={
  butcher:['Geniş savuruş','Hücum'],phantom:['Üçlü saldırı','Gölge adımı'],plague:['Zehir bulutu','Asit sütunları'],
  juggernaut:['Yer sarsıntısı','Çifte şok dalgası'],overlord:['Alev kılıçları','Kızıl salvo']
}
function bossHud(s){
  const z=s.zombies.find(a=>a.boss)
  const el=$('boss')
  $('wave').hidden=!!z
  el.hidden=!z
  if(!z)return
  const cfg=bosses[z.kind]
  if(el.dataset.id!==z.id||el.dataset.wave!==String(s.wave)){
    el.dataset.id=z.id;el.dataset.wave=s.wave
    el.style.setProperty('--accent','#'+cfg.color.toString(16).padStart(6,'0'))
    $('boss-name').textContent=cfg.name.toLocaleUpperCase('tr-TR')
    $('boss-wave').textContent='DALGA '+s.wave
    el.dataset.hp=''
  }
  if(el.dataset.hp!==String(z.hp)){
    el.dataset.hp=z.hp
    const percent=Math.ceil(z.hp/z.maxHp*100)
    $('boss-health').textContent=z.hp+' / '+z.maxHp
    el.querySelector('[role=progressbar]').setAttribute('aria-valuenow',percent)
    $('boss-fill').style.transform=$('boss-lag').style.transform='scaleX('+z.hp/z.maxHp+')'
  }
  el.classList.toggle('defeated',z.dead)
  const hint=z.dead?'BOSS YENİLDİ':z.motion==='taunt'?'Aura  ·  +%'+Math.round(cfg.haste*100)+' hız  /  +%'+Math.round(cfg.power*100)+' hasar':
    z.motion==='attack'||z.motion==='special'?abilities[z.kind][Number(z.motion==='special')]:
    (s.left-1>0?(s.left-1)+' minyon':'')
  if($('boss-skill').textContent!==hint)$('boss-skill').textContent=hint
  return z
}
let lastKill=-300,streak=0,wave=0,lastTick=-1
export function hud(s,p,events){
  const vs=s.mode==='vs',w=weapons[p.weapon],scoped=p.aim&&p.weapon==='sniper'
  const low=p.hp>0&&p.hp<25
  $('world').classList.toggle('critical',low)
  $('critical').classList.toggle('active',low)
  const incoming=events.find(e=>e.type==='hit'&&e.id===p.id)
  const hurt=$('hurt')
  if(incoming)hurt.dataset.angle=incoming.angle
  hurt.style.opacity=Math.min(.98,p.hit*3.9)
  if(p.hit)hurt.style.setProperty('--source',(p.yaw-Number(hurt.dataset.angle||0)+Math.PI)+'rad')
  $('scope').hidden=!scoped
  $('cross').hidden=scoped||p.dead||p.fall||p.block>0
  const motion=p.air?6:Math.hypot(p.mx,p.mz)*.61
  const bloom=(p.aim?4:7)+motion+p.heat*1.04+Math.min(9,p.recoil*130)-p.duck
  $('cross').style.setProperty('--gap',bloom+'px')
  const boss=bossHud(s)
  if(wave!==s.wave||lastTick>s.tick){
    streak=0;lastKill=-300;wave=s.wave
    if(!boss)announce('callout',(vs?'TUR ':'DALGA ')+String(wave).padStart(2,'0'),1540)
  }
  lastTick=s.tick
  if(events.some(e=>e.type==='clear'))announce('callout','DALGA TEMİZLENDİ',1640)
  const hits=events.filter(e=>e.type==='hit'&&e.by===p.id)
  const kills=events.filter(e=>(e.type==='death'||e.type==='lava')&&e.by===p.id).length
  if(kills){
    streak=(s.tick-lastKill<222?streak:0)+kills;lastKill=s.tick
    if(streak>=2)announce('streak',streak+'× SERİ',1470)
  }
  if(hits.length||kills){
    const node=$('marker')
    const kind=hits.some(e=>e.sever)?'sever':hits.some(e=>e.zone==='head')?'head':kills?'kill':'body'
    node.dataset.kind=kind
    node.classList.toggle('kill',kills>0)
    node.getAnimations().forEach(a=>a.cancel())
    node.animate([{opacity:1,transform:'scale(1.46)'},{opacity:1,transform:'scale(.91)',offset:.28},
      {opacity:0,transform:'scale(1.11)'}],kills?360:230)
  }
  const content=(k,html)=>{if($(k).lastHTML!==html){$(k).innerHTML=html;$(k).lastHTML=html}}
  content('wave',vs?`<span>${s.score[0]}</span> Tur ${s.wave} / 9 <span>${s.score[1]}</span>`:
    `Dalga ${s.wave} <i></i> ${s.left} Zombi`)
  content('health',`<small>${heroes[p.character][0]}${vs?' · '+teamName(p.team):''}</small><strong>${icon('heart')} ${p.hp}</strong><div><b style="width:${Math.min(p.hp,100)}%"></b></div>`)
  content('ammo',`<small>${!vs?p.cash+' ₭ &nbsp; · &nbsp; ':''}${p.kills} Leş</small><strong>${w.name} ${w.mag?`<b>${p.ammo}</b> / ${w.mag}`:''}</strong>
  <div>${p.shield?(w.mag?'[E] Kalkan':p.block?'Blok':p.shieldCD?'Kalkan '+p.shieldCD.toFixed(1)+' sn':'[Sağ tık] Kalkan'):'[Q] Tekme'} ${p.kickCD?'· '+p.kickCD.toFixed(1):''}</div>`)
  let msg=''
  if(s.phase==='round')msg=(s.result<0?'Berabere':teamName(s.result)+' kazandı')+' · '+Math.ceil(s.time)
  else if(p.dead||p.fall)msg=p.lava?'Lavlara düştün':p.dead?'Elendin':''
  else if(s.phase==='break')msg=`<button data-action="shop">[B] Mağaza &nbsp; / &nbsp; ${Math.ceil(s.time)} sn</button>`
  else if(p.reload>0)msg='Şarjör değişiyor'
  else if(w.mag&&!p.ammo)msg='[R / Sol tık] Şarjör değiştir'
  content('status',msg)
  content('feed',s.wave===1&&s.tick<300?'WASD &nbsp; Hareket &nbsp; / &nbsp; Sol tık &nbsp; Saldır &nbsp; / &nbsp; Q &nbsp; Tekme &nbsp; / &nbsp; Esc &nbsp; Ayarlar':'')
}
