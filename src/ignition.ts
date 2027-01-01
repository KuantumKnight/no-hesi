// Loading is measured in completed startup tasks. Only the brake disc and
// the driving notes run on a clock — neither can advance the progress bar.
const facts = [
  {
    name:'High revs',
    icon:'gauge',
    text:'The RX-8 is the only rotary in the garage. It revs to 9,000 RPM.'
  },
  {
    name:'Passing lights',
    icon:'car',
    text:'The G 63 and the delivery van only consider moving over after two headlight flashes.'
  },
  {
    name:'Alpine Pass',
    icon:'mountain',
    text:'Rain turns to snow high on Alpine Pass. Look for the cableway near the summit.'
  },
  {
    name:'Close passes',
    icon:'arrow-autofit-width',
    text:'A Razor Close pass leaves under 55 cm of space. It’s worth 120 base points.'
  },
  {
    name:'Meridian Coast',
    icon:'building-bridge',
    text:'The 30 km main loop crosses two suspension bridges and runs through Long Cliff Tunnel.'
  },
  {
    name:'Keep the combo',
    icon:'stopwatch',
    text:'Even an ordinary overtake resets the five-second combo timer if it scores points.'
  }
]

export function createIgnition(){
  const root=document.querySelector<HTMLElement>('#ignition')!
  root.innerHTML=`
    <div class="brake" aria-hidden="true">
      <svg viewBox="0 0 800 800" class="disc"><use href="/ignition.svg#disc"/></svg>
      <svg viewBox="0 0 800 800"><use href="/ignition.svg#caliper"/></svg>
      <span><b>0</b><small>%</small></span>
    </div>
    <div class="ignition-load">
      <svg viewBox="-2 -1 81 20" preserveAspectRatio="none" aria-hidden="true">
        <use href="/ignition.svg#word" transform="translate(-1 1.5)" fill="#fc2007" stroke="#fc2007"/>
        <use href="/ignition.svg#word" fill="white" stroke="#090a0b"/>
      </svg>
      <div class="ignition-track" role="progressbar" aria-label="Loading No Hesi"><i></i></div>
      <div class="ignition-stage" role="status">Starting renderer</div>
    </div>
    <div class="ignition-fact">
      <svg viewBox="0 0 24 24" aria-hidden="true"><use/></svg>
      <div><strong></strong><p></p></div>
    </div>`
  const bar=root.querySelector<HTMLElement>('.ignition-track')!
  const stage=root.querySelector('.ignition-stage')!
  const readout=root.querySelector('.brake b')!
  const note=root.querySelector('.ignition-fact')!
  let index=Math.floor(Math.random()*facts.length)
  function nextFact(){
    const fact=facts[index]
    note.querySelector('strong')!.textContent=fact.name
    note.querySelector('p')!.textContent=fact.text
    note.querySelector('use')!.setAttribute('href','/menu/icons.svg#'+fact.icon)
    index=(index+1)%facts.length
  }
  nextFact()
  const timer=window.setInterval(nextFact,5800)
  return {
    progress(completed:number,total:number,label:string){
      const percent=Math.floor(100*Math.min(1,Math.max(0,completed/total)))
      bar.style.setProperty('--progress',percent+'%')
      bar.setAttribute('aria-valuenow',String(percent))
      readout.textContent=String(percent)
      if(stage.textContent!==label)stage.textContent=label
    },
    finish(){
      clearInterval(timer)
      root.remove()
    },
    fail(error:unknown){
      clearInterval(timer)
      root.innerHTML='<div class="ignition-error" role="alert"><strong>Load failed</strong><p></p><button type="button">Retry</button></div>'
      root.querySelector('p')!.textContent=error instanceof Error?error.message:String(error)
      root.querySelector('button')!.onclick=()=>location.reload()
    }
  }
}
