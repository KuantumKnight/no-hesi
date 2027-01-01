import {addRun,createStyle,MAX_COMBO,readRecords,type RunEnd} from './style.ts'
import type {Frame} from './types.ts'

const names={pass:'Overtake',close:'Close pass',razor:'Razor close',thread:'Threaded',rival:'Rival beaten'}
const chains=['Threaded','Double thread','Triple thread','Insane thread']
const number=(value:number)=>value.toLocaleString('en-US')

// Small DOM overlay. It writes to the page only when a displayed value changes.
export function createHud(load:()=>string|null,save:(text:string)=>void){
  const root=document.querySelector<HTMLElement>('#style')!
  const scoreText=root.querySelector('b')!,multiplier=root.querySelector('i')!
  const bar=root.querySelector<HTMLElement>('u')!,call=root.querySelector('p')!
  const summary=document.querySelector<HTMLElement>('#records')!
  const style=createStyle(),records=readRecords(load())
  let lastPass=''
  let enabled=true,shown=-1,shownCombo=-1,shownLeft=-1,hideAt=0,counted=0
  // Compare only with completed attempts. A pause saves the current score
  // for recovery, but it must never create a new target mid-run.
  let target=records.best
  function showRecords(){
    summary.hidden=!enabled || !records.close
    summary.textContent=`Best run ${number(records.best)} · Top combo ×${records.combo} · ${number(records.close)} close passes`
  }
  function say(text:string,kind:string,now:number,hold=900){
    call.textContent=text
    root.dataset.kind=kind
    // Restart the pop animation for back-to-back passes.
    call.classList.remove('pop')
    void call.offsetWidth
    call.classList.add('pop')
    hideAt=now+hold
  }
  function clearCall(){
    call.classList.remove('pop')
    call.textContent=''
    delete root.dataset.kind
    hideAt=0
  }
  function finish(run:RunEnd){
    checkpoint(run)
    target=records.best
    counted=0
    lastPass=''
  }
  function update(frame:Frame,now:number){
    if(!enabled)return []
    const {events,ended,lost}=style.update(frame)
    if(lost)say('Rival passed you','end',now)
    if(ended){
      finish(ended)
      say('Run '+number(ended.score),'end',now,2600)
    }
    for(const event of events){
      const {kind,chain}=event
      const label=chain?chains[Math.min(chain,chains.length)-1]+(chain>4?' ×'+chain:''):names[kind]
      lastPass=`${label} +${number(event.points)}`
      if(kind!=='pass'){
        say(lastPass,kind,now,chain?1300:900)
        if(chain){
          root.style.setProperty('--glow',String(Math.min(1,.45+chain*.14)))
          root.classList.remove('lit')
          void root.offsetWidth
          root.classList.add('lit')
        }
      }
    }
    if(target>0 && style.score>target){
      target=0
      say('Personal best!','best',now,1800)
    }
    if(hideAt && now>=hideAt)clearCall()
    if(style.score!==shown){shown=style.score;scoreText.textContent=shown?number(shown):''}
    if(style.combo!==shownCombo){shownCombo=style.combo;multiplier.textContent=shownCombo>1?'×'+shownCombo:'';root.classList.toggle('max',shownCombo===MAX_COMBO)}
    const left=Math.round(style.left(frame.tick)*50)/50
    if(left!==shownLeft){shownLeft=left;bar.style.transform=`scaleX(${left})`}
    return events
  }
  // Keep the run through a pause, but never lose a record if the page closes.
  function checkpoint(run:RunEnd=style.run){
    if(!run.score)return
    addRun(records,{...run,close:run.close-counted})
    counted=run.close
    save(JSON.stringify(records))
    showRecords()
  }
  function setEnabled(on:boolean){
    if(enabled && !on){
      const run=style.finish()
      if(run)finish(run)
      clearCall()
    }
    enabled=on
    showRecords()
  }
  function setVisible(on:boolean){
    root.hidden=!on || !enabled
    if(root.hidden){
      clearCall()
      root.classList.remove('lit')
    }
  }
  showRecords()
  return {update,checkpoint,setEnabled,setVisible,
    get summary(){return {score:style.score,combo:style.combo,records,lastPass,enabled}}}
}
