import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, KHRMeshQuantization } from '@gltf-transform/extensions'
import { reorder, weld } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'

// Keep the fleet order and the metre-scale, +Z-facing frames of far_*.
const originals = JSON.parse(await readFile('assets/commuters.json','utf8'))
const models = originals.map(({file}) => file.slice(5,-4))
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const output = new Document()
const scene = output.createScene()
const buffer = output.createBuffer()
await MeshoptSimplifier.ready

function reduce(indices, positions, normals, triangles) {
  if (indices.length <= triangles * 3) return indices
  const [result] = MeshoptSimplifier.simplifyWithAttributes(
    Uint32Array.from(indices), positions, 3, normals, 3, [.018, .018, .018], null,
    triangles * 3, .035, ['Permissive', 'Prune'])
  return result
}

// The rims alone can cost several thousand triangles. At this distance the
// whole wheel spans about four pixels. Cap the tyres and shade in the hubs.
function wheels({ positions, normals, colors, indices }, hubs, wheel) {
  // Measure both sidewalls near the contact patch to exclude the axle.
  let inside = Infinity, outside = -Infinity
  for (let i = 0; i < wheel.length; i += 3) {
    if (wheel[i+1] > -.75 * hubs[0][1]) continue
    inside = Math.min(inside, wheel[i])
    outside = Math.max(outside, wheel[i])
  }
  assert(inside < 0 && outside > 0)
  const sides = 10
  for (const [x, radius, z] of hubs) {
    const first = positions.length / 3
    for (const side of [-1, 1]) {
      const ax = x + Math.sign(x) * (x * side > 0 ? outside : inside)
      for (let i = 0; i < sides; i++) {
        const angle = i * 2 * Math.PI / sides
        const y = Math.cos(angle), dz = Math.sin(angle)
        positions.push(ax, radius * (1 + y), z + radius * dz)
        normals.push(side * .8, y * .6, dz * .6)
        colors.push(3, 3, 4)
      }
      positions.push(ax, radius, z)
      normals.push(side, 0, 0)
      colors.push(50, 54, 58)
    }
    const right = first + sides + 1
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      indices.push(first + i, first + j, right + i, right + i, first + j, right + j,
        first + sides, first + j, first + i, right + sides, right + i, right + j)
    }
  }
}

function trim(indices, positions, normals, colors, hubs) {
  const glass = [], details = []
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2]
    const center = k => (positions[3*a+k] + positions[3*b+k] + positions[3*c+k]) / 3
    const x = center(0), y = center(1), z = center(2)
    if (hubs.some(([cx, r, cz]) => Math.abs(x - cx) < .25 && Math.hypot(y - r, z - cz) < r + .015)) continue
    // Preserve the window boundaries independently of the grille and chrome.
    const blue = colors[3*a+2]
    const window = blue === 7
    if (window) glass.push(a, b, c)
    else details.push(a, b, c)
  }
  assert(glass.length)
  return [...reduce(glass, positions, normals, 150), ...reduce(details, positions, normals, 510)]
}

function addMesh(name, data) {
  const { positions, normals, colors, indices } = data
  assert(indices.length && positions.length === normals.length && positions.length / 3 < 65536)
  const accessor = (type, array) => output.createAccessor().setType(type).setArray(array).setBuffer(buffer)
  const part = output.createPrimitive()
    .setIndices(accessor('SCALAR', new Uint16Array(indices)))
    .setAttribute('POSITION', accessor('VEC3', new Float32Array(positions)))
    .setAttribute('NORMAL', accessor('VEC3', Int8Array.from(normals,v=>Math.round(v*127))).setNormalized(true))
  if (colors.length) {
    assert.equal(colors.length, positions.length)
    part.setAttribute('COLOR_0', accessor('VEC3', new Uint8Array(colors)).setNormalized(true))
  }
  scene.addChild(output.createNode(name).setMesh(output.createMesh(name).addPrimitive(part)))
}

for (const [id, model] of models.entries()) {
  const doc = await io.readBinary(await readFile('public/cars/' + model + '.glb'))
  const nodes = doc.getRoot().listNodes()
  const node = name => nodes.find(n => n.getName() === name)
  const wheel = node('near_wheel')
  const { hubs } = wheel.getExtras()
  const tyre = wheel.getMesh().listPrimitives()[0].getAttribute('POSITION').getArray()
  let before = 0, after = 0
  for (const key of ['paint', 'trim', 'lights']) {
    const src = node('far_' + key).getMesh().listPrimitives()[0]
    const indices = src.getIndices().getArray()
    const positions = src.getAttribute('POSITION').getArray()
    const normal = src.getAttribute('NORMAL')
    assert(normal.getNormalized() && normal.getArray() instanceof Int8Array)
    const normals = Float32Array.from(normal.getArray(), v=>v/127)
    const colors = src.getAttribute('COLOR_0')?.getArray()
    const keep = key === 'trim' ? trim(indices, positions, normals, colors, hubs)
      : reduce(indices, positions, normals, key === 'lights' ? 250 : 900)
    const data = { positions: [], normals: [], colors: [], indices: [] }
    const remap = new Map()
    for (const index of keep) {
      if (!remap.has(index)) {
        remap.set(index, remap.size)
        const start = index * 3
        data.positions.push(...positions.subarray(start, start + 3))
        data.normals.push(...normals.subarray(start, start + 3))
        if (colors) data.colors.push(...colors.subarray(start, start + 3))
      }
      data.indices.push(remap.get(index))
    }
    if (key === 'trim') wheels(data, hubs, tyre)
    addMesh(id + '_' + key, data)
    before += indices.length / 3
    after += data.indices.length / 3
  }
  assert(after < before && after < 2150,model+' horizon budget')
  console.log(model, before, '->', after, 'triangles')
}

const sources = originals.map(({title,author,source,license,licenseUrl})=>({title,author,source,license,licenseUrl}))
const asset = {
  file: 'cars/horizon.glb',
  title: 'Distant traffic',
  author: [...new Set(sources.map(s => s.author))].join(', '),
  source: 'assets/horizon.json',
  license: 'Per model · CC BY, BY-NC or BY-NC-SA 4.0',
  modifications: 'Simplified the eleven traffic exteriors and replaced detailed wheels with capped tyres. Each vehicle retains the terms in its individual credit.',
  sources
}
output.getRoot().getAsset().extras = asset
await output.transform(weld(), reorder({encoder:MeshoptEncoder,target:'performance'}))
output.createExtension(KHRMeshQuantization).setRequired(true)
await writeFile('public/' + asset.file, await io.writeBinary(output))
await writeFile('assets/horizon.json', JSON.stringify(asset, null, 2) + '\n')
