// Traffic keeps its number across cameras, replays and detail levels. Reserve
// the next five IDs after the 480 traffic cars for the player's garage.
export function registration(id:number,model:number,highSpeed=false){
  if(id===0 && model===0)return 'SRVS 33'
  if(id===0 && model===3)return 'SRI 46'
  const slot=id || 480+model
  // The suffix permutes both number ranges. The quadratic coefficient is
  // divisible by 2, 3 and 5, and the linear one is coprime to 900 and 9000.
  const n=slot*(180*slot+631)+20467
  const prefix=n^(n>>>7)
  if(highSpeed){
    const series=['RS','SV','SR','VS','VR','RV','SI','IS','IR','RI','IV','VI']
    return series[prefix%series.length]+' '+(100+n%900)
  }
  const letters='ABCDEFGHJKLMNPRSTUVWXYZ'
  return letters[Math.floor(prefix/letters.length)%letters.length]+letters[prefix%letters.length]+' '+(1000+n%9000)
}

function blank(c:CanvasRenderingContext2D,height:number,band:number,hardware:boolean){
  const mid=height/2
  c.save()
  const enamel=c.createLinearGradient(0,0,0,height)
  enamel.addColorStop(0,'#adb4b7')
  enamel.addColorStop(.12,'#e5e8e6')
  enamel.addColorStop(.41,'#fbfbf7')
  enamel.addColorStop(1,'#c8cfd0')
  c.fillStyle='#333b41'
  c.fillRect(0,0,512,height)
  c.beginPath()
  c.roundRect(5,5,502,height-10,12)
  c.clip()
  c.fillStyle=enamel
  c.fillRect(0,0,512,height)
  c.fillStyle='#154584'
  c.fillRect(0,0,band,height)
  c.lineWidth=4
  c.strokeStyle='#ffffff9c'
  c.stroke()
  c.textAlign='center'
  c.textBaseline='middle'
  const badge=(band+5)/2
  c.fillStyle='#eabd59'
  c.beginPath()
  c.arc(badge,mid-24,9,0,2*Math.PI)
  c.fill()
  c.strokeStyle='#c9edfa'
  c.lineWidth=3
  for(const v of [mid-12,mid-5]){
    c.beginPath()
    c.moveTo(badge-15,v)
    c.bezierCurveTo(badge-2,v-7,badge+2,v+7,badge+15,v)
    c.stroke()
  }
  c.fillStyle='#f9fcff'
  c.font='bold 24px Arial'
  c.fillText('PM',badge,mid+16)
  if(height>164){
    c.font='bold 25px Arial'
    c.fillStyle='#22446c'
    c.fillText('PORT MERIDIAN',(band+512)/2,28)
  }
  if(hardware)for(const edge of [band+20,487]){
    c.fillStyle='#d6dad9'
    c.beginPath()
    c.arc(edge,mid+1,10,0,2*Math.PI)
    c.fill()
    const steel=c.createLinearGradient(edge,mid-8,edge,mid+8)
    steel.addColorStop(0,'#ced1d1')
    steel.addColorStop(.5,'#828b92')
    steel.addColorStop(1,'#3a4147')
    c.fillStyle=steel
    c.beginPath()
    c.arc(edge,mid-1,8,0,2*Math.PI)
    c.fill()
    c.fillStyle='#242b32'
    c.fillRect(edge-5,mid-2,10,3)
  }
  c.restore()
}

// Stamp the same metal blank 480 times in the traffic atlas. The larger
// player plates use physical screws instead of the painted heads.
let trafficBlank:HTMLCanvasElement|undefined
export function paintRegistration(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,serial:string,hardware=true){
  const height=512*h/w,compact=height>164
  const band=compact?64:54
  c.save()
  c.translate(x,y)
  if(w===128 && h===32 && hardware){
    if(!trafficBlank){
      trafficBlank=document.createElement('canvas')
      trafficBlank.width=w
      trafficBlank.height=h
      const base=trafficBlank.getContext('2d')!
      base.scale(w/512,w/512)
      blank(base,height,band,true)
    }
    c.drawImage(trafficBlank,0,0)
    c.scale(w/512,w/512)
  }else{
    c.scale(w/512,w/512)
    blank(c,height,band,hardware)
  }
  // Thin light under-edge and a graphite face mimic pressed registration dies.
  c.font='bold 100px Bahnschrift, "Arial Narrow", Arial, sans-serif'
  c.textBaseline='alphabetic'
  c.textAlign='center'
  const text=c.measureText(serial)
  const cap=text.actualBoundingBoxAscent+text.actualBoundingBoxDescent
  c.translate((band+512)/2,height/2+(compact?9:0))
  c.scale((512-band-80)/text.width,height*(compact?.57:.68)/cap)
  const baseline=cap/2-text.actualBoundingBoxDescent
  c.fillStyle='#ffffff'
  c.fillText(serial,0,baseline+2)
  c.fillStyle='#111922'
  c.fillText(serial,0,baseline)
  c.restore()
}
