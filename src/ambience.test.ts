import {test} from 'node:test'
import assert from 'node:assert/strict'
import {surroundings} from './ambience.ts'
import {BRIDGES,CROSSINGS,TUNNEL} from './road.ts'

// A flat island: sea everywhere the height is asked for beyond 40 m, or nowhere.
const land=(sea:boolean,urban=0)=>({height:()=>sea?-5:20,extra:new Uint8ClampedArray(),sample:()=>urban})
const at=(s:number,route=0)=>({s,d:7.3,route})

test('each place has its own sound, and the tunnel shuts the weather out',()=>{
  const bridge=surroundings(at((BRIDGES[0].from+BRIDGES[0].to)/2),land(true),1,false)
  assert(bridge.bridge>.95 && bridge.rain===1 && bridge.echo===0)
  const inland=surroundings(at(BRIDGES[0].from-600),land(false),0,true)
  assert(inland.shore===0 && inland.bridge===0 && inland.rain===0 && inland.night===1)
  assert(surroundings(at(BRIDGES[0].from-600),land(true),0,true).shore>.1)
  assert(surroundings(at(CROSSINGS[2]),land(false,1),0,false).echo>.95)
  const tunnel=surroundings(at((TUNNEL[0]+TUNNEL[1])/2),land(true,1),1,false)
  assert(tunnel.rain===0 && tunnel.shore===0 && tunnel.city===0)
  const pass=surroundings(at(23200,3),land(false),1,false)
  assert(pass.snow>.9 && pass.rain<.1)
})
