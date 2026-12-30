import {test} from 'node:test'
import assert from 'node:assert/strict'
import {officeFacadeVSpan,fullAtlasVSpan} from './officeFacade.ts'

test('office towers use fewer atlas rows on short tiers and retain the full-height cell',()=>{
  assert.deepEqual(officeFacadeVSpan(21),[5/64,11/64])
  assert.deepEqual(officeFacadeVSpan(42),[2/64,14/64])
  assert.deepEqual(officeFacadeVSpan(64),fullAtlasVSpan)
})

test('office tiers select whole window rows and preserve the outer atlas gutters',()=>{
  for(let height=18;height<=64;height+=.25){
    const [top,bottom]=officeFacadeVSpan(height)
    const first=Math.round(top*64),last=Math.round(bottom*64)
    const rows=last-first
    assert.equal(rows,Math.min(16,Math.round(height/3.6)))
    assert.equal(top,first===0?fullAtlasVSpan[0]:first/64)
    assert.equal(bottom,last===16?fullAtlasVSpan[1]:last/64)
    assert.ok(height/rows>=3.2 && height/rows<=4.1)
    assert.ok(top>=fullAtlasVSpan[0] && bottom<=fullAtlasVSpan[1] && bottom>top)
  }
})

test('window crops are bounded even for procedural tiers outside the current height range',()=>{
  const [top,bottom]=officeFacadeVSpan(2)
  assert.equal(bottom-top,1/64)
  assert.deepEqual(officeFacadeVSpan(120),fullAtlasVSpan)
})
