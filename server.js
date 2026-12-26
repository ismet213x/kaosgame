import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {randomInt,randomUUID} from 'node:crypto'
import {networkInterfaces} from 'node:os'
import {execFile,spawn} from 'node:child_process'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {WebSocketServer} from './vendor/ws/wrapper.mjs'
import {Match,characters} from './src/simulation.js'
import {STEP} from './src/physics.js'

const types={html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css',glb:'model/gltf-binary',
  hdr:'image/vnd.radiance',png:'image/png',woff2:'font/woff2',svg:'image/svg+xml'}
// Only the host clock advances gameplay. Coalesce stale movement after a
// transport stall, keeping discrete button presses in their original order.
function enqueue(c,m,game){
  if(!Number.isSafeInteger(m.seq)||m.seq<=c.lastSeq||m.wave!==game.wave||
    !m.input||typeof m.input!=='object')return
  c.lastSeq=m.seq
  const actions=Array.isArray(m.actions)?m.actions.filter(a=>a&&typeof a.cmd==='string'&&a.cmd!=='buy'&&typeof a.arg!=='object').slice(0,6):[]
  c.frames.push({seq:m.seq,input:m.input,actions,wave:m.wave})
  if(c.frames.length>3){
    const skipped=c.frames.shift(),first=c.frames[0]
    if(skipped.wave===first.wave&&skipped.actions.length)
      first.actions=skipped.actions.concat(first.actions).slice(0,6)
  }
}
function consume(c,g){
  const frame=c.frames.shift()
  if(frame&&frame.wave===g.wave){
    const p=g.players.find(p=>p.id===c.id)
    if(p)g.applyFrame(p,frame)
    c.missing=0
  }else if(c.lastSeq&&++c.missing===12){
    const {yaw,pitch}=g.inputs[c.id]
    g.input(c.id,{yaw,pitch})
  }
}

export function host(){
  const rooms=new Map()
  const app=createServer(async(req,res)=>{
    const path=req.url.split('?')[0].slice(1)||'index.html'
    const ext=path.split('.').pop()
    if(!Object.hasOwn(types,ext)||path.includes('..')||! /^(index\.html|style\.css|arena_assets\/dikhololo_night_1k\.hdr|(?:assets|vendor\/three|src)\/[\w./-]+)$/.test(path)){
      res.writeHead(404);res.end();return
    }
    try{
      const file=await readFile(new URL(path,import.meta.url))
      res.writeHead(200,{'Content-Type':types[ext],'Cache-Control':['woff2','png','glb','hdr'].includes(ext)?'no-cache':'no-store',
        'X-Content-Type-Options':'nosniff'})
      res.end(file)
    }catch{res.writeHead(404);res.end()}
  })
  const sockets=new WebSocketServer({server:app,path:'/arena',maxPayload:2048})
  // The HTTP listener already reports bind errors. ws also forwards the same event.
  sockets.on('error',err=>{if(app.listening)console.error(err.message)})
  function send(c,data){if(c.readyState===1)c.send(JSON.stringify(data))}
  const roster=r=>r.members.map(({id,character,team})=>({id,character,team}))
  function publish(r){
    const players=roster(r)
    for(const c of r.members)send(c,{type:'lobby',id:c.id,code:r.code,mode:r.mode,leader:players[0].id,players})
  }
  function leave(c){
    const r=c.room
    if(!r)return
    r.members=r.members.filter(p=>p!==c);c.room=null
    if(!r.members.length){rooms.delete(r.code);return}
    if(r.game){
      r.game.players=r.game.players.filter(p=>p.id!==c.id)
      if(r.game.vs&&new Set(r.members.map(p=>p.team)).size<2){
        r.game.phase='over';r.game.result=r.members[0].team
      }
    }else publish(r)
  }
  sockets.on('connection',(c,req)=>{
    if(req.headers.origin){
      try{if(new URL(req.headers.origin).host!==req.headers.host)return c.close()}
      catch{return c.close()}
    }
    c.id=randomUUID().slice(0,10)
    const error=message=>send(c,{type:'error',message})
    c.on('close',()=>leave(c));c.on('error',()=>leave(c))
    c.on('message',raw=>{
      let m
      try{m=JSON.parse(raw)}catch{return}
      if(!m||typeof m!=='object')return
      if(m.type==='leave')return leave(c)
      let r=c.room
      if(!r){
        if(m.type==='create'){
          let code
          do{code=String(randomInt(100000,1000000))}while(rooms.has(code))
          r={members:[],code,mode:'coop'};rooms.set(code,r)
        }else if(m.type==='join'){
          r=rooms.get(String(m.code))
          if(!r)return error('Bu kodla bir grup bulunamadı.')
          if(r.game)return error('Maç devam ediyor.')
          if(r.members.length>=5)return error('Grup dolu.')
        }else return
        c.character=characters.includes(m.character)?m.character:characters[randomInt(3)]
        c.room=r;c.team=r.members.length%2;r.members.push(c)
        publish(r);return
      }
      if(r.game){
        if(m.type==='frame')enqueue(c,m,r.game)
        if(m.type==='input'&&m.input)r.game.input(c.id,m.input)
        if(m.type==='cmd'&&typeof m.arg!=='object')r.game.command(c.id,m.cmd,m.arg)
        return
      }
      const leader=c===r.members[0]
      if(m.type==='team'&&[0,1].includes(m.team))c.team=m.team
      else if(leader&&m.type==='mode'&&['coop','vs'].includes(m.mode))r.mode=m.mode
      else if(leader&&m.type==='start'){
        if(r.mode==='vs'&&new Set(r.members.map(p=>p.team)).size!==2)return error('İki takımda da en az bir oyuncu olmalı.')
        r.game=new Match(roster(r),r.mode)
        for(const p of r.members){
          p.frames=[];p.lastSeq=0;p.missing=0
          send(p,{type:'start',state:r.game.snapshot()})
        }
        return
      } else return
      publish(r)
    })
  })
  let last=performance.now(),acc=0
  const timer=setInterval(()=>{
    const now=performance.now()
    acc+=Math.min(.25,(now-last)/1000);last=now
    while(acc>=STEP){
      acc-=STEP
      for(const r of rooms.values()){
        const g=r.game
        if(!g)continue
        for(const c of r.members)consume(c,g)
        g.step()
        if(g.tick%3===0||g.phase==='over'){
          const data=JSON.stringify({type:'state',state:g.snapshot(),events:g.events.splice(0)},(k,v)=>typeof v==='number'?Math.round(v*1000)/1000:v)
          for(const c of r.members)if(c.readyState===1&&c.bufferedAmount<262144)c.send(data)
          if(g.phase==='over')r.game=null
        }
      }
    }
  },8)
  app.on('close',()=>{clearInterval(timer);sockets.close()})
  return app
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const port=Number(process.env.PORT)||8080
  const localURL='http://127.0.0.1:'+port+'/'
  function openGame(){
    if(process.env.KAOS_OPEN==='1'&&process.platform==='win32'){
      const chrome=join(process.env.ProgramFiles||'C:\\Program Files','Google','Chrome','Application','chrome.exe')
      if(existsSync(chrome)){
        const window=spawn(chrome,['--new-window',localURL],{detached:true,stdio:'ignore'})
        window.unref()
        return
      }
      execFile('rundll32.exe',['url.dll,FileProtocolHandler',localURL],{windowsHide:true})
    }
  }
  const app=host()
  app.on('error',async error=>{
    if(error.code==='EADDRINUSE'){
      const page=await fetch(localURL).then(r=>r.text()).catch(()=>'')
      if(page.includes('<title>Kaos Ortamı</title>')){
        console.log('Kaos Ortamı • '+localURL);openGame();process.exit(0)
      }
    }
    console.error(error.message);process.exit(1)
  })
  app.listen(port,process.env.HOST||'0.0.0.0',()=>{
    console.log('Kaos Ortamı • '+localURL)
    if(!process.env.HOST)for(const adapter of Object.values(networkInterfaces()).flat()){
      if(!adapter.internal&&adapter.family==='IPv4')console.log('LAN • http://'+adapter.address+':'+port+'/')
    }
    openGame()
  })
}
