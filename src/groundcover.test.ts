import assert from 'node:assert/strict'
import test from 'node:test'
import {groundcoverSlots} from './groundcover.ts'

test('groundcover keeps every cell touching the fade circle in its original order',()=>{
  for(const side of [60,150,190]){
    const slots=groundcoverSlots(side),r=side/2
    let i=0
    for(let y=0;y<side;y++)for(let x=0;x<side;x++){
      if(slots[i]===x && slots[i+1]===y){i+=2;continue}
      // Nearest point of the entire unit cell, including both jitter extremes.
      const dx=Math.max(0,x-r,r-x-1),dy=Math.max(0,y-r,r-y-1)
      assert(dx*dx+dy*dy>r*r)
    }
    assert.equal(i,slots.length)
    assert(i/2<side*side*.84)
  }
})
