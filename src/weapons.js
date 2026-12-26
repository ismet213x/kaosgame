// Times in seconds, distances in metres. All balancing data is shared by host and client.
const melee = (name, price, damage, period, range, push, arc) =>
  ({name,price,damage,period,range,push,arc,slot:'melee'})
const gun = (name,price,damage,period,mag,reload,kick,spread,range,pellets=1) =>
  ({name,price,damage,period,mag,reload,kick,spread,range,pellets,push:pellets>1?2.7:4+kick*1.5,slot:'ranged'})
export const weapons = {
  fists:melee('Yumruk',0,22,.39,1.68,4,.58),
  bat:melee('Beyzbol Sopası',340,49,.59,2.4,8,.82),
  hammer:melee('Çekiç',600,73,.67,2.16,10,.72),
  sledge:melee('Balyoz',1250,150,.98,2.63,18,1.05),
  katana:melee('Katana',2700,127,.43,2.84,7,1.1),
  pistol:gun('Tabanca',2950,26,.19,14,1.18,1.15,.027,17),
  heavy:gun('Ağır Tabanca',4350,72,.42,8,1.53,2.7,.022,20),
  uzi:gun('Uzi',6300,21,.081,32,1.76,.78,.049,17),
  shotgun:gun('Pompalı',8500,29,.79,7,2.08,3.2,.128,13,9),
  ak:gun('AK-47',11500,49,.112,30,2.15,1.44,.029,25),
  sniper:gun('Keskin Nişancı',15500,780,1.2,5,2.47,3.8,.023,34)
}
export const kick = melee('Tekme',0,52,.94,2.22,23,.73)
export const versusGear = [
  ['fists'],['bat'],['hammer'],['sledge'],['katana'],
  ['bat','pistol'],['hammer','uzi'],['sledge','shotgun'],['katana','ak']
]
export function equip(p,id) {
  const w=weapons[id]
  p[w.slot]=p.weapon=id
  if(w.mag) p.ammo=w.mag
  p.reload=p.heat=p.block=0
  p.aim=false
}
export function purchase(p,id) {
  const w=Object.hasOwn(weapons,id)&&weapons[id]
  if(!w || w.price>p.cash || w.price<= (weapons[p[w.slot]]?.price??0)) return false
  p.cash-=w.price
  equip(p,id)
  return true
}
