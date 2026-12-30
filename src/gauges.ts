import * as THREE from 'three/webgpu'
import { CROSSINGS, districtName, LENGTH, road, shoreline, wrap } from './road.ts'
import { instruments } from './instruments.ts'
import type { Player } from './types.ts'

export function dashboard(model:number) {
  const canvas = document.createElement('canvas')
  // Put navigation at the top so the 911's oversized UVs clamp to its
  // header. Follow it with 256 rows of tachometer/plate and 128 of cluster.
  canvas.width = 512
  canvas.height = 512
  const c = canvas.getContext('2d',{alpha:false})!
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.flipY = false
  // The cluster is almost parallel to the image plane. Generating a fresh
  // mip pyramid for every telemetry update is expensive and unnecessary.
  map.generateMipmaps = false
  map.magFilter = map.minFilter = THREE.LinearFilter
  const material = new THREE.MeshBasicMaterial({ map, toneMapped: false, fog: false })
  const accent=['#ffcb54','#57b0ff','#ff5d39','#ff514b','#64e2ff'][model]
  const white = '#f7fbff'
  function label(t: string, x: number, y: number, size: number, fill = white) {
    c.font = `600 ${size}px "Segoe UI", sans-serif`
    c.fillStyle = fill
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(t, x, y)
  }

  // Build the map once in world coordinates. Apply the vehicle transform
  // to the display so the coastline and overpasses stay registered to the road.
  const quays = new Path2D(), streets = new Path2D(), route = new Path2D()
  const point = (path:Path2D,s:number,d:number,start=false) => {
    const v=road(s,d)
    if(start)path.moveTo(v.x,v.z)
    else path.lineTo(v.x,v.z)
  }
  for(let block=0;block<LENGTH/500;block++) {
    const start=block*500
    for(const side of [-1,1]){
      const {distance,port,city}=shoreline(block,side)
      for(let i=0;i<=500;i+=25) point(quays,start+i,distance*side,i===0)
      for(let i=500;i>=0;i-=25) point(quays,start+i,(side<0?890:510)*side)
      quays.closePath()
      const step=port?125:city?100:250
      for(let d=distance+65;d<500;d+=step) {
        for(let i=0;i<=500;i+=25)point(streets,start+i,d*side,i===0)
      }
      for(let i=0;i<500;i+=step){
        point(streets,start+i,(distance+65)*side,true)
        point(streets,start+i,510*side)
      }
    }
  }
  for(const s of CROSSINGS){
    point(streets,s,-110,true)
    point(streets,s,110)
  }
  for(let s=0;s<=LENGTH;s+=15) point(route,s,0,s===0)
  route.closePath()

  function navigation(p: Player) {
    const here = road(p.s, p.d)
    const sin = Math.sin(here.yaw), cos = Math.cos(here.yaw)
    c.save()
    c.scale(1, .455)
    c.beginPath()
    c.rect(0, 0, 512, 282)
    c.clip()
    c.fillStyle = '#12374a'
    c.fillRect(0, 0, 512, 282)
    c.save()
    const center=model===1?166:250
    c.translate(center,204)
    c.scale(.39,.39)
    c.transform(-cos,-sin,sin,-cos,0,0)
    c.translate(-here.x,-here.z)
    c.fillStyle='#1c2b3c'
    c.fill(quays)
    c.lineWidth=8
    c.strokeStyle='#304156'
    c.stroke(streets)
    for (const [color, size] of [['#526377',66], ['#0e1724',57], [accent,15]] as const) {
      c.strokeStyle = color
      c.lineWidth = size
      c.stroke(route)
    }
    c.restore()
    c.fillStyle='#245089'
    c.fillRect(25,88,72,42)
    label('A6',61,107,27)
    c.fillStyle = '#09131f'
    c.fillRect(0,0,512,44)
    label(districtName(p.s), 132, 20, 24)
    const s = wrap(p.s)
    label(`${(s/1000).toFixed(1)} km`, 442, 20, 23, accent)
    if(model===1){
      c.fillStyle='#10141d'
      c.fillRect(328,44,184,238)
      c.fillStyle=accent
      c.fillRect(328,44,2,238)
      label('M4',420,90,31,accent)
      label(String(Math.round(p.rpm/10)*10),420,156,52)
      label('RPM',420,214,25)
    }
    c.translate(center, 204)
    c.rotate(-p.yaw)
    c.beginPath()
    c.moveTo(0, -27)
    c.lineTo(21, 19)
    c.lineTo(0, 11)
    c.lineTo(-21, 19)
    c.closePath()
    c.fillStyle = '#ff6135'
    c.fill()
    c.strokeStyle = white
    c.lineWidth = 4
    c.stroke()
    c.restore()
  }

  // Cache all fixed artwork below the map. The 911 shares this texture
  // with the exterior plate, including while parked in the garage.
  c.fillStyle='#06090e'
  c.fillRect(0,0,512,512)
  if(model===4){
    c.fillStyle='#d7d8d4'
    c.fillRect(256,128,256,60)
    c.fillStyle='#1d497f'
    c.fillRect(256,128,27,60)
    label('PM  0911',396,158,43,'#13171e')
  }
  const paint=instruments(c,model)
  const face=document.createElement('canvas')
  face.width=512
  face.height=384
  face.getContext('2d',{alpha:false})!.drawImage(canvas,0,-128)
  let previous = -Infinity, lastPosition = -Infinity, lastGear = 0, lastSpeed = 0, lastRpm = 0, lastMap = -Infinity
  function update(p: Player, time: number) {
    // Paused inspections can change speed at the same station and tick.
    const replaced=time===previous && (p.speed!==lastSpeed || p.rpm!==lastRpm)
    if (!replaced && p.gear===lastGear && time >= previous && time - previous < 1/24 && Math.abs(lastPosition-p.s)<5) return false
    // Stroking the city map costs more than the dials. Refresh it at half their
    // rate, and at once after a jump. Its canvas region persists in between.
    const chart=replaced || time<lastMap || time-lastMap>1/14 || Math.abs(lastPosition-p.s)>=5
    lastPosition = p.s
    lastGear = p.gear
    lastSpeed = p.speed
    lastRpm = p.rpm
    previous = time
    c.drawImage(face,0,128)
    paint(p)
    if(model!==2 && chart){
      navigation(p)
      lastMap=time
    }
    map.needsUpdate = true
    return true
  }
  return {material, update}
}
