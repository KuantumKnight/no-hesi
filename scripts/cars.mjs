import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { joinPrimitives, prune, simplifyPrimitive, transformPrimitive } from '@gltf-transform/functions'
import { MeshoptSimplifier } from 'meshoptimizer'

const files = {
  'mid-engine-supercar': '153bb0ff391dbcd816acb2f22cec30e212f65fffd6477ed903a20783cfbc2e3a',
  'sport-sedan': 'f17f4ab1b646743e5593266262b447744ea82aaf096d8a24863b1010bab6d7bf',
  'executive-sedan': 'ebee0b15f33ea53442b8f0b803cceacba636f935bdc89b78220f4d18671b408c',
  'hot-hatchback': 'fab901c9018e8c95d7157cb88427a458e865028d5547f00065310147cc5366ab',
  'luxury-suv': '40990c9f7c06e5407d8f52186ec2a393322e339acfaf88cd8a50e382daa5f8b8',
  'electric-fastback': 'd7dae8863d0b6fc4fd42a6201b19f86cb67f3e3497fbe385d602396941939929',
}
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
await MeshoptSimplifier.ready
await Promise.all(['assets', 'public/cars','.tools/cars'].map(dir => mkdir(dir, {recursive:true})))
const credits = []
for (const [name, sha256] of Object.entries(files)) {
  const url = `https://models.vinish.dev/realistic-cars/${name}.glb`
  const path = `.tools/cars/${name}.glb`
  const bytes = await readFile(path).catch(async error => {
    if (error.code !== 'ENOENT') throw error
    const response = await fetch(url)
    if (!response.ok) throw Error(`${response.status} ${url}`)
    return Buffer.from(await response.arrayBuffer())
  })
  assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256, url)
  await writeFile(path, bytes)
  const doc = await io.readBinary(bytes)
  const asset = doc.getRoot().getAsset()
  const player = name === 'sport-sedan' || name === 'mid-engine-supercar'
  credits.push({ ...asset.extras, url, sha256, changes: player
    ? 'Live instruments and mirrors, material adjustments and wheel animation in game.'
    : 'Two exterior detail levels, instanced rotating wheels, omitted interiors, registration plates and runtime lighting.' })
  if (!player) await traffic(doc)
  await writeFile(`public/cars/${name}.glb`, player ? bytes : await io.writeBinary(doc))
}
await writeFile('assets/cars.json', JSON.stringify(credits, null, 2)+'\n')

// Render all cars of the same shape and distance in a handful of instanced draws.
async function traffic(doc) {
  const root = doc.getRoot()
  const nodes = root.listNodes()
  const scene = root.listScenes()[0]
  const buffer = root.listBuffers()[0]
  const dark = [0.01, 0.012, 0.015]
  for (const far of [false, true]) {
    const groups = { paint: [], trim: [], lights: [] }
    if(!far)groups.wheel=[]
    for (const node of nodes) {
      if (node.getName() === 'Steering_Wheel') continue
      const wheel = !far && node.getName().startsWith('Wheel_')
      if(wheel && node.getName()!=='Wheel_FL')continue
      for (const src of node.getMesh().listPrimitives()) {
        const mat = src.getMaterial()
        const name = mat.getName()
        if (!wheel && !/^(Paint_|Gap|Arch|Under|Glass|Chrome|Piano|Lens|Lamp_|LED|Grille|Mesh_|Plate$|Tyre|Tread|Alloy|Disc$|Mirror$|Reflector)/.test(name)) continue
        if (/^Lens/.test(name) || (far && /^(Gap|Arch|Chrome|Mirror|Reflector|Piano|Disc|Under|Lamp_Wall|Lamp_Amber)/.test(name))) continue
        const key = wheel ? 'wheel' : name.startsWith('Paint') ? 'paint' : name.startsWith('LED') ? 'lights' : 'trim'
        const part = doc.createPrimitive().setIndices(src.getIndices().clone())
        for (const attr of ['POSITION','NORMAL']) {
          const accessor = src.getAttribute(attr)
          part.setAttribute(attr, accessor.clone().setArray(accessor.getArray().slice()))
        }
        if (!['Plate','Reflector'].includes(name)) {
          const ratio = key === 'lights' ? (far ? .22 : .65) : (far ? .025 : .14)
          simplifyPrimitive(part, {simplifier: MeshoptSimplifier, ratio, error:far ? .06 : .008})
        }
        if (!part.getIndices().getCount()) continue
        if(!wheel)transformPrimitive(part, node.getWorldMatrix())
        if (key !== 'paint') {
          const color = name === 'LED_Red' ? [1,.008,.004] : name === 'LED' ? [.74,.86,1]
            : name === 'Plate' ? [.58,.60,.63] : /^(Tread|Tyre|Sidewall|Mesh_)/.test(name) ? dark
            : mat.getBaseColorFactor().slice(0,3)
          const values = new Uint8Array(part.getAttribute('POSITION').getCount()*3)
          for (let i=0;i<values.length;i++) values[i]=Math.round(color[i%3]*255)
          part.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(values).setNormalized(true).setBuffer(buffer))
        }
        groups[key].push(part)
      }
    }
    for (const [key, parts] of Object.entries(groups)) {
      const name = (far ? 'far_' : 'near_') + key
      const part = joinPrimitives(parts)
      assert(part.getIndices().getCount() > 0, name)
      const node=doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(part))
      if(key==='wheel'){
        const hubs=['FL','FR','RL','RR'].map(side=>nodes.find(n=>n.getName()==='Wheel_'+side).getTranslation())
        node.setExtras({hubs})
      }
      scene.addChild(node)
      for (const source of parts) source.dispose()
      console.log(name, part.getIndices().getCount()/3)
    }
  }
  for (const node of nodes) node.dispose()
  await doc.transform(prune())
}
