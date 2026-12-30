import * as THREE from 'three/webgpu'
import { CROSSINGS, districtName, LENGTH, road, shoreline, wrap } from './road.ts'
import { specs } from './dynamics.ts'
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
  const centerTach=model===2||model===4
  const limit=specs[model].limit
  const fullScale=model===2?10000:8000
  const cyan=['#72cfff','#ef594e','#ffac54','#ff8c3f','#64e2ff'][model]
  const white = '#f7fbff'
  function label(t: string, x: number, y: number, size: number, fill = white) {
    c.font = `600 ${size}px "Segoe UI", sans-serif`
    c.fillStyle = fill
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(t, x, y)
  }
  const angle = (n: number) => Math.PI * (.8 + 1.4 * n)
  function scaleMarks(x: number, scale: number) {
    c.save()
    c.translate(x, 98)
    for (let i = 0; i <= 40; i++) {
      c.save()
      c.rotate(angle(i / 40))
      const major = i % 5 === 0
      c.fillStyle = scale === 1 && i >= Math.ceil(40*limit/fullScale) ? '#ff4828' : major ? white : '#738296'
      c.fillRect(major ? 63 : 72, -1, major ? 14 : 5, major ? 3 : 2)
      c.restore()
      if (major) label(String(i * scale / 5), 50 * Math.cos(angle(i/40)), 50 * Math.sin(angle(i/40)), 12)
    }
    c.restore()
  }
  function needle(x: number, value: number, tach: boolean) {
    c.save()
    c.translate(x, 98)
    c.beginPath()
    c.arc(0, 0, 82, angle(0), angle(Math.min(value,1)))
    c.strokeStyle = tach && value > limit/fullScale ? '#ff4527' : cyan
    c.lineWidth = 5
    c.stroke()
    c.rotate(angle(Math.min(value,1)))
    c.fillStyle = '#ff643b'
    c.fillRect(19, -2, 64, 4)
    c.restore()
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
    c.translate(250,204)
    c.scale(.39,.39)
    c.transform(-cos,-sin,sin,-cos,0,0)
    c.translate(-here.x,-here.z)
    c.fillStyle='#1c2b3c'
    c.fill(quays)
    c.lineWidth=8
    c.strokeStyle='#304156'
    c.stroke(streets)
    for (const [color, size] of [['#526377',66], ['#0e1724',57], [cyan,15]] as const) {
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
    label(`${(s/1000).toFixed(1)} km`, 442, 20, 23, cyan)
    c.translate(250, 204)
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

  // Paint the fixed markings once. Redrawing 123 tick marks and their
  // labels during every telemetry update would contend with scene submission.
  function dialTransform(){
    c.save()
    c.translate(0,384)
    c.scale(1,.72)
  }
  function faceplate(){
    c.fillStyle = '#050910'
    c.fillRect(0,0,512,512)
    dialTransform()
    scaleMarks(94,1)
    scaleMarks(418,40)
    if(!centerTach){
      label('km/h', 256, 135, 21, cyan)
      label('× 1000', 94, 138, 14)
      label(model===3?'GR    SUPRA':model===1?'M4   COMPETITION':'M4   TRACK',256,27,14,cyan)
      for(let i=0;i<25;i++){
        c.fillStyle='#222c35'
        c.fillRect(177+i*6.4,155,5,9)
      }
    }
    c.restore()
    if(centerTach){
      c.save()
      c.translate(0,128)
      c.fillStyle='#d7d8d4'
      c.fillRect(256,0,256,60)
      c.fillStyle='#1d497f'
      c.fillRect(256,0,27,60)
      label('PM  0911',396,30,43,'#13171e')
      c.translate(128,128)
      for(let i=0;i<=40;i++){
        c.save()
        c.rotate(Math.PI*(.76+1.48*i/40))
        c.fillStyle=i>=40*limit/fullScale?'#fd4828':white
        c.fillRect(i%5===0?87:102,-1,i%5===0?29:14,i%5===0?5:2)
        c.restore()
        if(i%5===0)label(String(i*fullScale/40000),77*Math.cos(Math.PI*(.76+1.48*i/40)),77*Math.sin(Math.PI*(.76+1.48*i/40)),16)
      }
      label('km/h',0,34,21,cyan)
      c.restore()
    }
    const face=document.createElement('canvas')
    face.width=512
    face.height=384
    face.getContext('2d',{alpha:false})!.drawImage(canvas,0,-128)
    return face
  }
  const face=faceplate()
  let previous = -Infinity, lastPosition = -Infinity
  function update(p: Player, time: number) {
    if (time >= previous && time - previous < 1/24 && Math.abs(lastPosition-p.s)<5) return false
    lastPosition = p.s
    previous = time
    const speed = Math.abs(p.speed * 3.6)
    c.drawImage(face,0,128)
    const gear=p.gear<0?'R':p.gear===0?'N':'D'+p.gear
    dialTransform()
    needle(94, p.rpm/fullScale, true)
    needle(418, speed/320, false)
    if(centerTach){
      c.restore()
      c.save()
      c.translate(128,256)
      c.beginPath()
      c.arc(0,0,119,.76*Math.PI,Math.PI*(.76+1.48*p.rpm/fullScale))
      c.strokeStyle='#fc5335'
      c.lineWidth=11
      c.stroke()
      label(String(Math.round(speed)),0,-8,66)
      label(gear,0,80,35)
    } else {
      label(String(Math.round(speed)), 256, 82, 83)
      label(gear, 418, 98, 36)
      for(let i=0;i<Math.min(25,Math.round(25*p.rpm/limit));i++){
        c.fillStyle=i>=22?'#fa4820':cyan
        c.fillRect(177+i*6.4,155,5,9)
      }
    }
    c.restore()
    if(model===2){
      c.fillStyle='#180d06'
      c.fillRect(0,0,512,128)
      label(gear,65,64,74,cyan)
      label(String(Math.round(p.rpm/10)*10)+' RPM',310,64,60,cyan)
    }else navigation(p)
    map.needsUpdate = true
    return true
  }
  return {material, update}
}
