import * as T from 'three/webgpu'
import type {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

// Narrow reader for the 2D DX10 DDS files emitted by block-textures.mjs.
// Three's DDSLoader currently covers BC6H in DX10 headers, but not BC4/BC7.
export class BlockLoader extends T.CompressedTextureLoader {
  parse(buffer:ArrayBuffer){
    const header=new DataView(buffer)
    const read=(at:number)=>header.getUint32(at,true)
    if(read(0)!==0x20534444 || read(4)!==124 || read(84)!==0x30315844 ||
       read(132)!==3 || read(140)!==1)throw Error('Expected a single 2D DX10 DDS texture')
    const dxgi=read(128),height=read(12),width=read(16),mipmapCount=read(28)
    if(![80,98,99].includes(dxgi) || !width || !height ||
        mipmapCount!==1+Math.floor(Math.log2(Math.max(width,height))))throw Error('Unexpected DDS format or levels')
    const mask=dxgi===80, mipmaps=[]
    let offset=148
    for(let level=0;level<mipmapCount;level++){
      const w=Math.max(1,width>>level),h=Math.max(1,height>>level)
      const length=Math.ceil(w/4)*Math.ceil(h/4)*(mask?8:16)
      mipmaps.push({width:w,height:h,data:new Uint8Array(buffer,offset,length)})
      offset+=length
    }
    if(offset!==buffer.byteLength)throw Error('DDS length mismatch')
    return {width,height,mipmapCount,mipmaps,isCubemap:false,format:mask?T.RED_RGTC1_Format:T.RGBA_BPTC_Format}
  }
}

export function registerBlocks(loader:GLTFLoader){
  const blocks=new BlockLoader(loader.manager)
  const name='MSFT_texture_dds'
  loader.register(parser=>({
    name,
    loadTexture(index:number){
      const ext=parser.json.textures[index].extensions?.[name]
      return ext?parser.loadTextureImage(index,ext.source,blocks):null
    }
  }))
}
