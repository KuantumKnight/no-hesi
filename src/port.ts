import * as THREE from 'three/webgpu'
import { LENGTH, road, shoreline } from './road.ts'
import { fullAtlasVSpan, officeFacadeVSpan, type FaceVSpan } from './officeFacade.ts'

type Point = [number, number, number]
const tile = 512
const pi = Math.PI
const {cos, sin} = Math
const seeded = (seed: number) => () => (seed = Math.imul(1664525,seed) + 1013904223 >>> 0) / 4294967296

function surface(width: number, height=width) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d')!
}

function texture(ctx: CanvasRenderingContext2D) {
  const map = new THREE.CanvasTexture(ctx.canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}

// One atlas keeps all static objects in a district in a single draw.
async function atlas() {
  const [steel,concrete,paving,leaves] = await Promise.all([
    'container_side_diff_1k.jpg','concrete_panels_diff_1k.jpg','aerial_asphalt_01_diff_1k.jpg','jacaranda_tree_leaves_alpha_1k.png'
  ].map(async file=>{
    const img = new Image()
    img.src = import.meta.env.BASE_URL + 'port/' + file
    await img.decode()
    return img
  }))
  const c = surface(tile*4)
  const rand = seeded(144)
  function cell(n:number) {
    c.setTransform(1,0,0,1,(n%4)*tile,Math.floor(n/4)*tile)
  }
  function rect(fill:string,x=0,y=0,w=tile,h=tile) {
    c.fillStyle = fill
    c.fillRect(x,y,w,h)
  }
  rect('white')
  cell(1)
  c.drawImage(concrete,0,0,tile,tile)
  cell(2)
  c.drawImage(paving,0,0,tile,tile)
  cell(3)
  c.filter='grayscale(1) brightness(195%)'
  c.drawImage(steel,0,0,tile,tile)
  c.filter='none'
  for(let x=5;x<tile;x+=12) {
    rect('#191a2355',x,0,4)
    rect('#ffffff3a',x+4,0,2)
  }
  rect('#0e111555',0,0,512,20)
  rect('#0e111555',0,480,512,32)
  rect('#ffffff99',20,45,30,43)
  c.font = 'bold 84px sans-serif'
  c.fillStyle='#fffc'
  c.fillText('SEAWAY',70,290,358)
  // Lit offices share light in groups. Partial blinds and desk silhouettes break the grid.
  for(let i=0;i<6;i++) {
    cell(i+4)
    const warehouse = i===5
    const fw = [16,32,16,32,32,32][i]
    const fh = warehouse?128:32
    const trim = [2,6,1,3,4,1][i]
    const gap = [9,13,4,5,10,38][i]
    const glass = c.createLinearGradient(0,0,0,512)
    glass.addColorStop(0,['#50667c','#7d7e87','#39465a','#657585','#94959a','#a2a2a2'][i])
    glass.addColorStop(1,['#182838','#393945','#121926','#2c3945','#3a4147','#3f4953'][i])
    c.fillStyle=glass
    c.fillRect(0,0,tile,tile)
    if(warehouse) {
      c.drawImage(concrete,0,0,512,512)
      for(let x=0;x<tile;x+=5) rect('#11142242',x,0,2)
      rect('#181a2266',0,0,512,18)
      rect('#9a3921',0,20,512,17)
      rect('#2b3039',0,310,512,202)
    }
    for(let y=0;y<tile;y+=fh) {
      let lit = false
      const chance = .06+rand()*.34
      const warm = rand()>.29
      if(warehouse && y!==128) continue
      if(!warehouse) rect('#080f1f9a',0,y,512,4)
      for(let x=0;x<tile;x+=fw) {
        if(rand()<.47 || i===1) lit=rand()<chance
        const px = x+trim, py = y+5, w=fw-trim-1, h=fh-gap
        rect('#172232aa',px-1,py-1,w+2,h+2)
        if(lit) {
          rect(warm ? '#ffda9d':'#d8f4ff',px,py,w,h)
          rect('#332723'+Math.floor(30+rand()*110).toString(16),px,py+3,w,h-3)
          if(rand()<.35) rect('#363b47cc',px,py,w,rand()*.7*h)
          rect('#27314377',px+rand()*.4*w,py+h*.63,w*.47,h*.37)
        } else rect(rand()<.2?'#b2d4fe34':'#a0bdd810',px,py,w,h)
        if(fw===32) rect('#1e2b3f88',px+w*.54,py,1,h)
        rect('#ccd5e255',px,py+h,w,1)
      }
    }
    if(warehouse) {
      for(let x=10;x<tile;x+=128) {
        rect('#101729',x,350,108,162)
        rect('#616976',x+6,357,96,155)
        for(let y=362;y<512;y+=10) rect('#131a2844',x+6,y,96,3)
        rect('#ffdea0',x+31,328,44,8)
      }
    }
  }
  cell(10)
  c.drawImage(concrete,0,0,tile,tile)
  rect('#1b252e44')
  for(let x=20;x<512;x+=120) {
    rect('#171d29',x,6,12,500)
    rect('#ffffff99',x+10,8,7,490)
    rect('#d6b253',x-5,350,26,16)
  }
  // Rasterize two different branching silhouettes from the Jacaranda leaf mask.
  const brush = surface(96,48)
  brush.drawImage(leaves,270,0,754,478,0,0,96,48)
  const pixels=brush.getImageData(0,0,96,48)
  for(let i=0;i<pixels.data.length;i+=4) pixels.data[i+3]=pixels.data[i]
  brush.putImageData(pixels,0,0)
  brush.globalCompositeOperation='source-in'
  for(let n=0;n<2;n++) {
    cell(12+n)
    c.strokeStyle='#312f32'
    for(let j=0;j<58;j++) {
      const a = rand()*pi*2, r=Math.sqrt(rand())
      const x=256+cos(a)*r*(n?130:184), y=212+sin(a)*r*152
      c.lineWidth=3+3*rand()
      c.beginPath()
      c.moveTo(248+rand()*16,512)
      c.quadraticCurveTo(256,300,x,y)
      c.stroke()
      for(let k=0;k<70;k++) {
        const t=rand()*pi*2, d=rand()*44
        const light = 10 + rand()*9 + 6*cos(t+1) + (250-y)*.03
        brush.fillStyle='hsl(85,21%,'+light+'%)'
        brush.fillRect(0,0,96,48)
        c.save()
        c.translate(x+d*cos(t),y+d*sin(t))
        c.rotate(t)
        c.drawImage(brush.canvas,-6,-8,32,16)
        c.restore()
      }
    }
  }
  return texture(c)
}

class Batch {
  vertices:number[]=[]
  indices:number[]=[]
  colors:number[]=[]
  uvs:number[]=[]
  color = new THREE.Color()
  origin = road(0)
  c=1
  s=0

  place(s:number,d:number,turn=0) {
    this.origin=road(s,d)
    this.c=cos(this.origin.yaw+turn)
    this.s=sin(this.origin.yaw+turn)
  }

  quad(a:Point,b:Point,c:Point,d:Point,tint:number,cell=0,light=1,shade=1,vSpan:FaceVSpan=fullAtlasVSpan) {
    const i=this.vertices.length/3
    const {r,g,b:blue}=this.color.setHex(tint).multiplyScalar(light)
    for(const [x,y,z] of [a,b,c,d]) {
      this.vertices.push(this.origin.x+x*this.c+z*this.s,y,this.origin.z+z*this.c-x*this.s)
      const v=y===a[1]?shade:1
      this.colors.push(r*v,g*v,blue*v)
    }
    this.indices.push(i,i+1,i+2,i,i+2,i+3)
    const u=cell%4*.25, v=1-Math.floor(cell/4)*.25
    const [top,bottom]=vSpan
    this.uvs.push(u+.004,v-bottom,u+.246,v-bottom,u+.246,v-top,u+.004,v-top)
  }

  box(x:number,y:number,z:number,w:number,h:number,l:number,tint:number,cell=0,light=1) {
    const a=x-w/2,b=x+w/2,p=y-h/2,q=y+h/2,j=z-l/2,k=z+l/2
    const shade=cell===0?.87:.57
    // Office windows (cells 4–8) should stay roughly one storey high. Warehouses,
    // containers and every other atlas cell keep their original full-cell UVs.
    const vSpan=cell>=4 && cell<=8?officeFacadeVSpan(h):fullAtlasVSpan
    this.quad([b,p,j],[a,p,j],[a,q,j],[b,q,j],tint,cell,light*.76,shade,vSpan)
    this.quad([a,p,k],[b,p,k],[b,q,k],[a,q,k],tint,cell,light*.92,shade,vSpan)
    const side=cell===3?10:cell
    this.quad([a,p,j],[a,p,k],[a,q,k],[a,q,j],tint,side,light*.64,shade,vSpan)
    this.quad([b,p,k],[b,p,j],[b,q,j],[b,q,k],tint,side,light,shade,vSpan)
    this.quad([a,q,j],[a,q,k],[b,q,k],[b,q,j],tint,cell===3?1:0,light*1.15)
    if(p>2) this.quad([a,p,k],[a,p,j],[b,p,j],[b,p,k],tint,0,light*.27)
  }

  beam(x:number,y:number,X:number,Y:number,z:number,w:number,tint:number) {
    const f=w*.5/Math.hypot(X-x,Y-y)
    const a=(Y-y)*f,b=(x-X)*f
    this.quad([x-a,y-b,z],[X-a,Y-b,z],[X+a,Y+b,z],[x+a,y+b,z],tint)
    this.quad([x,y,z-w/2],[X,Y,z-w/2],[X,Y,z+w/2],[x,y,z+w/2],tint,0,.65)
  }

  mesh(material:THREE.Material) {
    const g=new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.vertices,3))
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3))
    g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uvs,2))
    g.setIndex(this.indices)
    return new THREE.Mesh(g,material)
  }
}

function crane(b:Batch,number:number) {
  const paint=0xcf543d, accent=0xf2ceae, steel=0x374050
  for(const z of [-9,9]) {
    for(const x of [-12,12]) {
      b.box(x,3,z,4,3,8,steel)
      b.beam(x,4,x*.75,43,z,2.4,paint)
      b.beam(x,4,-x*.75,37,z,.8,paint)
      b.beam(x*.75,42,-6,69,z*.4,1.7,paint)
    }
    b.box(0,20,z,27,2,2,paint)
    b.box(0,41,z,25,3,3,paint)
  }
  for(const x of [-10,10]) {
    b.box(x,16,0,2,2.2,21,paint)
    b.box(x,42,0,2,2.2,21,paint)
  }
  b.box(-6,69,0,4,2.2,11,paint)
  b.box(-6,70.6,0,.75,.85,.75,0xff3513,0,7)
  for(const z of [-3.3,3.3]) {
    b.box(-10,44,z,112,1.9,1.5,paint)
    b.box(-10,47,z,112,.5,.5,accent)
    for(let i=-66;i<46;i+=4) b.beam(i,45,i+4,47,z,.27,paint)
    for(const x of [-65,-40,-20,24,45]) b.beam(-6,69,x,47,z,.32,steel)
    b.box(-65.7,47.7,z,.65,.65,.65,0xff4215,0,6)
  }
  b.box(29,50,0,17,7.8,10,accent,9)
  b.box(29,54,0,18,.55,11,steel)
  b.box(29,52,0,17.2,.6,10.3,paint)
  const trolley= -45+number%3*14
  b.box(trolley,43,0,6,2.5,9,steel)
  b.box(trolley,40,2,4,4,4,accent)
  b.box(trolley,40.5,2,4.15,1.6,4.16,0x34445d)
  b.box(trolley,22,0,3.3,1.5,12,0xf3a53d)
  for(const x of [trolley-1,trolley+1]) for(const z of [-3,3]) b.box(x,32,z,.14,20,.14,steel)
  if(number%2) b.box(trolley,20,0,2.6,2.5,12,0xc56f4f,3)
}

function tower(b:Batch,r:()=>number,w:number,h:number,l:number) {
  const facade=4+Math.floor(r()*5)
  const hue=[0xcce2ff,0xffdebe,0xe6eeff,0xe7ebff,0xdde7f1][facade-4]
  const parts=Math.ceil(h/64)
  const floor=h/parts
  const stepped=r()>.56
  const dark=0x313d50
  const accent=r()>.45?0xfad6a3:0x94deff
  b.box(0,5.5,0,w+5,8,l+5,0x677484,1)
  for(let j=0;j<parts;j++) {
    const y=9+j*floor
    if(j && stepped) { w*=.88; l*=.91 }
    b.box(0,y+floor/2,0,w,floor,l,hue,facade,1.64)
    b.box(0,y+floor,0,w+1,1.3,l+1,dark)
    if(j===parts-1 || stepped) b.box(0,y+floor-.8,0,w+.4,.48,l+.4,accent,0,1.45)
    if(facade===5 || facade===8)
      for(const x of [-.47,0,.47]) b.box(x*w,y+floor/2,0,.88,floor,l+.85,0x707581)
  }
  b.box(0,h+12,0,w*.69,6,l*.59,dark)
  b.box(w*.15,h+16,0,w*.33,3,l*.37,0x4c5863)
  if(r()>.3) {
    const a=r()*21+8
    b.box(0,h+14+a/2,0,.66,a,.66,dark)
    b.box(0,h+14+a,0,.93,.94,.93,0xff2d10,0,8)
  }
}

const cargo = [0x9b3a30,0x225d72,0xeb8043,0x36736d,0xa5b1ad,0x324263,0xa34b37]
function stacks(b:Batch,r:()=>number,count:number,base:number,depth:number) {
  for(let j=0;j<count;j++) {
    const h=1+Math.floor(r()*4)
    for(let k=0;k<h;k++) b.box(0,base+1.32+k*2.65,(j-(count-1)*.5)*2.7,12,2.59,2.56,cargo[Math.floor(r()*cargo.length)],3)
    if(depth>1) b.box(6*depth,base+1.32*h,(j-(count-1)*.5)*2.7,12*(depth-1),2.6*h,2.56,cargo[Math.floor(r()*cargo.length)],3)
  }
}

function ship(b:Batch,r:()=>number) {
  b.box(0,4.3,0,25,9,128,0x243549)
  b.box(0,1,0,25.3,2.1,129,0x84352c)
  b.box(0,8.8,0,25.4,1.1,129,0xb6a090)
  for(const x of [-12.5,12.5]) {
    b.quad([x,0,-64],[0,0,-74],[0,10,-88],[x,10,-64],0x233142)
    b.quad([x,9,-64],[0,9,-86],[0,10,-88],[x,10,-64],0xb6a090)
  }
  b.quad([-12.5,10,-64],[0,10,-88],[12.5,10,-64],[12.5,10,-63],0x52606b)
  b.box(0,15.6,48,17,13,16,0xb8b9b8)
  b.box(0,22,48,25,3.5,13,0xd3cabc)
  b.box(0,22,48,25.2,1.7,13.3,0x39445a)
  b.box(0,22,41.25,9,1.3,.2,0xffdb9a,0,2.8)
  b.box(0,27,48,.5,9,.5,0x363949)
  b.box(0,31.8,48,.72,.72,.72,0xfa2f12,0,7)
  b.box(0,17,59,6,16,6,0x843e38)
  b.box(0,25,59,6,2,6,0x16212f)
  for(let j=-56;j<34;j+=13) {
    for(let k=0;k<2+Math.floor(r()*3);k++) {
      for(const x of [-6,6]) b.box(x,10.68+k*2.67,j,11.85,2.59,12.2,cargo[Math.floor(r()*cargo.length)],3)
    }
  }
}

function warehouse(b:Batch,r:()=>number) {
  const h=12+r()*11
  b.box(0,h/2+1.5,0,52,h,45,0xcddeef,9)
  b.box(0,h+1.5,0,53,.7,46,0x4b5661)
  b.box(0,h+2,0,48,.6,41,0x687885,1)
  for(let x=-18;x<20;x+=10) {
    b.box(x,h+2.6,0,3,1,32,0x394354)
    b.box(x,h+3.2,0,2,.3,31,0x95b5ca)
    b.box(x,h+1,-22.6,.84,.4,.4,0xffd9a5,0,3)
  }
  for(const z of [-20,0,20]) b.box(0,h+3,z,2,1.5,3,0x687079)
}

function cylinder(b:Batch,x:number,z:number,base:number,h:number,radius:number,tint:number) {
  const sides=radius>4?20:10
  for(let j=0;j<sides;j++) {
    const a=j*pi*2/sides, t=(j+1)*pi*2/sides
    const u=x+cos(a)*radius,v=z+sin(a)*radius,X=x+cos(t)*radius,Z=z+sin(t)*radius
    const shade=.5+.43*Math.cos(a-.62)
    b.quad([u,base,v],[X,base,Z],[X,base+h,Z],[u,base+h,v],tint,0,shade,.65)
    b.quad([u,base+h,v],[X,base+h,Z],[x,base+h,z],[x,base+h,z],tint,0,.8)
  }
}

function refinery(b:Batch,r:()=>number) {
  for(const z of [-14,14]) {
    cylinder(b,0,z,1.5,17,12,0xc4c5c5)
    cylinder(b,0,z,14.5,1.5,12.1,0x866554)
    cylinder(b,0,z,18,1,12.3,0xcaced1)
    b.box(0,10,z-12.25,1,17,.5,0x40414a)
  }
  b.box(20,9,0,12,15,49,0xc3bdb7,9)
  for(const z of [-9,9]) {
    const h=6+4*r()
    for(let j=0;j<9;j++) cylinder(b,18,z,j*h+10,h,2.35,j%2?0xc6bfb1:0xac4a3a)
    b.box(18,10+9*h,z,1.2,1.2,1.2,0xff2806,0,8)
  }
  for(const y of [6,8]) b.box(-14,y,0,1,1,58,0xd3b181)
  for(const z of [-23,-12,0,12,23]) b.box(-14,5,z,.6,7,.6,0x485365)
}

interface Light { x:number; z:number; y:number; color:number }

function district(b:Batch,trees:Batch,block:number,side:number,lights:Light[]) {
  const r=seeded(2951+block*2+side)
  const {port,city,distance}=shoreline(block,side)
  const edge=distance*side
  const start=block*500
  function vertex(s:number,d:number,y=1.5):Point {
    const p=road(s,d)
    return [p.x,y,p.z]
  }
  b.place(0,0)
  for(let s=start;s<start+500;s+=50) {
    const l=vertex(s,edge), k=vertex(s+50,edge)
    b.quad(l,k,vertex(s+50,edge,-1),vertex(s,edge,-1),0x657083,1)
    for(const [a,d] of [[distance,100],[100,180],[180,340],[340,side<0?890:510]]) {
      b.quad(vertex(s,a*side),vertex(s+50,a*side),vertex(s+50,d*side),vertex(s,d*side),0xafb6c7,2)
    }
    b.quad(l,k,vertex(s+50,edge+side*1.5,1.54),vertex(s,edge+side*1.5,1.54),0xa08f6c)
  }
  for(let s=start+25;s<start+500;s+=50) {
    b.place(s,edge+side*3)
    const h=port?29:11
    b.box(0,h/2+.7,0,.26,h,.26,0x414957)
    b.box(0,h+1,0,.85,.7,port?5:2,0x1e2c3c)
    const color=port?0xffc688:0xffe8c2
    b.box(0,h+.7,0,1,.55,port?4.8:1.8,color,0,5)
    if(port) lights.push({...b.origin,y:h+.7,color})
    if(!city) {
      b.place(s,side*(distance+28),pi/2)
      stacks(b,r,11,1.5,1)
    }
    if((s-start-25)%100===0) {
      b.place(s,side*(distance+70))
      if(!city) warehouse(b,r)
      else tower(b,r,36+r()*23,21+Math.pow(r(),2)*70,36)
    }
  }
  if(port) {
    for(const offset of [154,287,417]) {
      b.place(start+offset,-100)
      crane(b,offset)
    }
    b.place(start+207,-62)
    ship(b,r)
  } else if(!city) {
    for(const offset of [133,237,345]) {
      b.place(start+offset,side*162)
      refinery(b,r)
    }
  }
  // Staggered depth bands leave sightlines across the harbor and over the low sheds.
  for(let band=0;band<3;band++) {
    const count=band===0?6:band===1?5:4
    for(let j=0;j<count;j++) {
      const s=start+(j+.5)*500/count
      const d=side*(distance+131+band*94+r()*15)
      b.place(s,d,r()*.25)
      const h=city ? 35+Math.pow(r(),2)*145 : 18+25*r()
      const width=side===1?29:46
      if(city || band>0) tower(b,r,width+r()*13,h,width+r()*9)
      else if(port) warehouse(b,r)
    }
  }
  const treeCount=port?14:city?102:43
  for(let i=0;i<treeCount;i++) {
    const d=distance+(port?106:city?13:5)+r()*(city?20:8)
    trees.place(start+r()*500,side*d,r()*pi)
    const h=6+Math.pow(r(),.72)*(city?21:14)
    const w=h*(.43+r()*.15)
    const leaf=r()<.5?12:13
    const tint=r()<.6?0xabc7ce:0xd5cfad
    trees.quad([-w,1.5,0],[w,1.5,0],[w,h,0],[-w,h,0],tint,leaf,1.3,.5)
    trees.quad([0,1.5,-w],[0,1.5,w],[0,h,w],[0,h,-w],tint,leaf,1.3,.5)
  }
}

// Broken, viewer-facing columns of light on the channel.
function water(scene:THREE.Object3D,lights:Light[]) {
  const r=seeded(5876)
  const c=surface(512)
  c.fillStyle='#324a64'
  c.fillRect(0,0,512,512)
  for(let i=0;i<14500;i++) {
    c.fillStyle=r()<.52?'#15274174':'#a4c2d52f'
    c.fillRect(r()*512,r()*512,1+r()*20,1+r())
  }
  const wave=texture(c)
  wave.wrapS=wave.wrapT=THREE.RepeatWrapping
  wave.repeat.set(128,160)
  const sea=new THREE.Mesh(new THREE.PlaneGeometry(5600,5600),new THREE.MeshBasicMaterial({map:wave}))
  // This plane extends beneath the entire port. Let the road, cars and
  // waterfront write depth before it shades the remaining visible channel.
  sea.renderOrder=2
  sea.rotation.x=-pi/2
  sea.position.x=-760
  scene.add(sea)
  const g=surface(64,512)
  for(let y=0;y<512;y++) {
    const w=4+r()**3*32
    g.fillStyle='rgba(255,255,255,'+((1-y/512)*r()**2)+')'
    g.fillRect(32-w/2+(r()-.5)*10,y,w,1)
  }
  const glow=texture(g)
  const columns = new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-pi/2),new THREE.MeshBasicMaterial({
    map:glow,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false
  }),lights.length)
  columns.frustumCulled=false
  columns.layers.set(3)
  scene.add(columns)
  const m=new THREE.Object3D(), tint=new THREE.Color()
  return (s:number,time:number)=>{
    const p=road(s,7.3)
    wave.offset.x=time*.004
    wave.offset.y=time*.011
    columns.count=0
    for(const l of lights) {
      const dx=p.x-l.x,dz=p.z-l.z,d2=dx*dx+dz*dz
      if(d2>750*750) continue
      const d=Math.sqrt(d2)
      const f=l.y/(p.y+2+l.y)
      m.position.set(l.x+dx*f*.5,.05,l.z+dz*f*.5)
      m.rotation.y=Math.atan2(dx,dz)
      m.scale.set(10+1.5*sin(time*2+l.x),1,d*f)
      m.updateMatrix()
      columns.setMatrixAt(columns.count,m.matrix)
      columns.setColorAt(columns.count++,tint.setHex(l.color).multiplyScalar((1-d/750)*1.3))
    }
    columns.visible=columns.count>0
    if(!columns.visible)return
    columns.instanceMatrix.clearUpdateRanges()
    columns.instanceMatrix.addUpdateRange(0,columns.count*16)
    columns.instanceMatrix.needsUpdate=true
    if(columns.instanceColor) {
      columns.instanceColor.clearUpdateRanges()
      columns.instanceColor.addUpdateRange(0,columns.count*3)
      columns.instanceColor.needsUpdate=true
    }
  }
}

export async function createPort(scene:THREE.Object3D) {
  const map=await atlas()
  const solid=new THREE.MeshBasicMaterial({map,color:0xa0a6b4,vertexColors:true,side:THREE.DoubleSide})
  const foliage=new THREE.MeshBasicMaterial({map,color:0xa0a6b4,vertexColors:true,side:THREE.DoubleSide,alphaTest:.36})
  const lights:Light[]=[]
  const groups:THREE.Group[]=[]
  for(let block=0;block<LENGTH/500;block++) {
    for(const side of [-1,1]) {
      const b=new Batch(),trees=new Batch()
      district(b,trees,block,side,lights)
      const group=new THREE.Group()
      group.name='Quayside '+block+' / '+side
      group.add(b.mesh(solid),trees.mesh(foliage))
      for(const mesh of group.children)mesh.renderOrder=1
      groups.push(group)
      scene.add(group)
    }
  }
  const centers=groups.map((_,i)=>road(Math.floor(i/2)*500+250))
  const tide=water(scene,lights)
  return {
    update(s:number,time:number) {
      tide(s,time)
      const p=road(s)
      for(let i=0;i<groups.length;i++) {
        const b=centers[i],dx=p.x-b.x,dz=p.z-b.z
        groups[i].visible=dx*dx+dz*dz<1560*1560
      }
    }
  }
}
