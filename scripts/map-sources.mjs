// Download the CC0 Poly Haven sources used by the map into .tools/polyhaven.
// Run once before the bake scripts. Nothing here is served by the game.
import {mkdir,writeFile} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {dirname,join} from 'node:path'
const out='.tools/polyhaven',agent={headers:{'User-Agent':'Mozilla/5.0'}}
const hdris={kloofendal_48d_partly_cloudy_puresky:'2k',qwantani_sunset_puresky:'2k',qwantani_night_puresky:'2k'}
const textures={rock_face_03:'2k',aerial_rocks_02:'2k',snow_02:'2k',forest_floor:'1k',coast_sand_01:'1k',
  factory_brick:'1k',concrete_wall_008:'1k',plastered_wall_04:'1k',corrugated_iron_02:'1k',concrete_pavement:'1k',roof_07:'1k',grass_ground:'1k'}
const models={fir_tree_01:'1k',tree_small_02:'1k',boulder_01:'1k',coast_rocks_05:'1k',rock_moss_set_01:'1k',coast_land_rocks_04:'1k',
  fir_sapling_medium:'1k',fir_sapling:'1k',grass_medium_01:'1k',grass_medium_02:'1k',shrub_03:'1k',fern_02:'1k',nettle_plant:'1k',flower_heliophila:'1k',island_tree_01:'1k',island_tree_02:'1k'}
async function get(entry,file){
  if(existsSync(file))return
  const data=Buffer.from(await (await fetch(entry.url,agent)).arrayBuffer())
  if(createHash('md5').update(data).digest('hex')!==entry.md5)throw Error('Checksum mismatch '+entry.url)
  await mkdir(dirname(file),{recursive:true})
  await writeFile(file,data)
  console.log(file,(data.length/1e6).toFixed(1)+' MB')
}
const files=async id=>(await fetch('https://api.polyhaven.com/files/'+id,agent)).json()
for(const [id,res] of Object.entries(hdris))await get((await files(id)).hdri[res].hdr,join(out,id+'.hdr'))
for(const [id,res] of Object.entries(textures)){
  const f=await files(id)
  for(const [key,tag] of [['Diffuse','diff'],['nor_gl','nor'],['Rough','rough']])if(f[key])await get(f[key][res].jpg,join(out,id+'_'+tag+'.jpg'))
}
for(const [id,res] of Object.entries(models)){
  const {gltf}=(await files(id)).gltf[res],dir=join(out,id)
  await get(gltf,join(dir,id+'.gltf'))
  for(const [path,entry] of Object.entries(gltf.include??{}))await get(entry,join(dir,path))
}
console.log('done')
