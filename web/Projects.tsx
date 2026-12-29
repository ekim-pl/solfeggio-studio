import { Composer } from './Composer'
import { changeMode, composerMode, scoreMode, drumOn, toggleDrum, importMix, laneOffset } from '../composer'
import type { Studio } from '../presets'
import { names, octaves, trims, unpack, shape, type Voice } from '../tuning'
import { useEffect, useRef, useState } from 'react'
import { projectEngine } from '../projectAudio'
import { exchangeProject } from '../projectLink'
import { inspectProject } from '../project'
import { moodLanes, moodLocks } from '../mood'
import { soundscapeSources } from '../soundscape'
import { rackBuses, rackTypes } from '../rack'
import { keyLabel, keyTimbres, scaleNames, scaleIds } from '../keys'
import { drums, kits } from '../rhythm'
import type { Pair } from '../link'

type Props = { settings: Studio; pair?: Pair; signal?: AbortSignal; disabled: boolean; busy: (b: boolean)=>void }
const prefix='sol1:slp:'
const modes=['LIVE','SONG','SESSION','INFINITE','COMPOSER']
const sections=['Mix','Mood','Keys','Automation','Drums','FX','Arrangement']
const tones=[174,285,396,417,528,639,741,852,963]
const files=()=>Object.keys(localStorage).filter(k=>k.startsWith(prefix)).map(k=>k.slice(prefix.length))
function download(bytes: Uint8Array, name: string) {
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([new Uint8Array(bytes)]))
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}

export function Projects({settings,pair,signal,disabled,busy}:Props) {
  const [opened,expand]=useState(false)
  const [session,newSession]=useState(0)
  // Reuse editor memory while dragging controls. Audio and WAV renders use separate instances.
  const instance=useRef<WebAssembly.Instance | undefined>(undefined)
  const editor=useRef<HTMLDivElement>(null)
  const [record,updateRecord]=useState<Uint8Array>()
  const current=useRef<Uint8Array | undefined>(undefined)
  function setRecord(bytes:Uint8Array) {
    current.current=bytes
    updateRecord(bytes)
  }
  const [module,setModule]=useState<WebAssembly.Module>()
  const [section,tab]=useState('Mix')
  const [name,rename]=useState('Session')
  const [library,list]=useState<string[]>([])
  const [status,say]=useState('')
  const [url,setUrl]=useState('')
  const [seconds,duration]=useState(15)
  const [channel,setChannel]=useState(4)
  const [lane,track]=useState(0),[step,cursor]=useState(1),[drum,pad]=useState(0)
  const [bus,route]=useState(0),[slot,insert]=useState(0),[variant,select]=useState(0)
  const worker=useRef<Worker | undefined>(undefined)
  const sync=useRef<{pair:Pair;revision:number} | undefined>(undefined)
  useEffect(()=>()=>worker.current?.terminate(),[])
  useEffect(()=>()=>{if(url)URL.revokeObjectURL(url)},[url])
  async function load(bytes:Uint8Array, fromMix=false) {
    const wasm=module??await WebAssembly.compileStreaming(fetch(import.meta.env.BASE_URL + 'sol.wasm'))
    if (fromMix && !settings.solo && !settings.selected.length) throw Error('Select at least one tone in the mixer.')
    instance.current??=new WebAssembly.Instance(wasm)
    const engine=projectEngine(wasm,bytes,instance.current)
    if(fromMix) bytes=engine.edit((a,d)=>importMix(a,d,settings))
    if(bytes[16]===composerMode && new DataView(bytes.buffer,bytes.byteOffset).getUint32(24,true)<=512)
      bytes=engine.enableScore()
    newSession(n=>n+1)
    tab(bytes[16]>=composerMode?'Performance':'Mix')
    worker.current?.terminate(); setUrl("")
    setModule(wasm);setRecord(bytes);say('Project ready')
    try { list(files()) } catch { say('Browser storage unavailable. Download .slp to keep your work.') }
  }
  async function attempt(action:()=>unknown) {
    try { await action() } catch(e) { say(String(e)) }
  }
  async function exchange(upload:boolean) {
    if(!pair || !signal || disabled)return
    busy(true)
    try {
      say(upload?'Sending to RAM…':'Reading project…')
      const result=await exchangeProject(pair,signal,upload?record:undefined,sync.current?.revision)
      if(!upload) await load(result.bytes)
      sync.current={pair,revision:result.revision}
      say(upload?'Sent to RAM. Save on FM-1 to keep it.':'Read from FM-1')
    } finally { if(!signal.aborted)busy(false) }
  }
  function overdub(key:number,start:number,end:number) {
    if(module && current.current?.[16]===scoreMode) void attempt(()=>{
      worker.current?.terminate(); setUrl('')
      setRecord(projectEngine(module,current.current!,instance.current).overdub(key,start,end))
      say('Recorded locally')
    })
  }
  function edit(fn:(b:Uint8Array,v:DataView)=>void) {
    if(record && module) void attempt(()=>{
      worker.current?.terminate(); setUrl("")
      const x=projectEngine(module,current.current!,instance.current)
      const next=x.edit(fn)
      setRecord(next[16]===composerMode && record[16]<composerMode && inspectProject(next)!.events<=512?x.enableScore():next)
      say('Edited locally')
    })
  }
  function render(key?:number) {
    worker.current?.terminate()
    setUrl(''); say('Rendering…')
    const w=worker.current=new Worker(new URL('./projectWorker.ts',import.meta.url),{type:'module'})
    w.onmessage=({data})=>{
      if(data.error)say(data.error)
      else { setUrl(URL.createObjectURL(new Blob([data.wav],{type:'audio/wav'}))); say('Stereo · 44.1 kHz') }
      w.terminate()
    }
    w.onerror=()=>say('Rendering failed.')
    w.postMessage({module,bytes:record,seconds:key===undefined?seconds:2,key})
  }
  const b=record??new Uint8Array(0)
  const v=new DataView(b.buffer,b.byteOffset,b.byteLength)
  function field(label:string,at:number,min=0,max=100,word=false,options?:readonly string[]) {
    const value=word?v.getInt32(at,true):b[at]
    const update=(x:number)=>edit((a,d)=>{if(word)d.setInt32(at,x,true);else a[at]=x})
    return <label key={label}>{label}{options?
      <select value={value} onChange={e=>update(+e.target.value)}>{options.map((t,i)=><option key={t} value={i}>{t}</option>)}</select>:
      <input type="number" key={at+'-'+value} min={min} max={max} defaultValue={value}
        onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}
        onBlur={e=>{
          const x=e.target.valueAsNumber
          e.target.value=String(value)
          if(Number.isInteger(x)&&x>=min&&x<=max&&x!==value)update(x)
        }}/> }</label>
  }
  function choice(label:string,options:readonly string[],value:number,update:(i:number)=>void){
    return <label>{label}<select value={value} onChange={e=>update(+e.target.value)}>{options.map((t,i)=><option key={t} value={i}>{t}</option>)}</select></label>
  }
  const keyScale=scaleNames.find(name=>scaleIds[name]===b[48])
  const composing=b[16]>=composerMode
  const editors=composing?['Performance','Mix','Keys','Drums','FX','Mood']:sections
  function focus(i:number) {
    if(i<9) { setChannel(i); tab('Mix') }
    else if(i<15) { pad(i-9); tab('Drums') }
    else tab('Keys')
    editor.current?.scrollIntoView({block:'start'})
  }
  const at=84+channel*6
  const voice=unpack(b[at+3]>>2,b[at]>>1)
  function tune(change:Partial<Voice>) {
    const next={...voice,...change}
    edit(a=>{
      a[at]=(a[at]&1)+2*shape(next)
      a[at+3]=(a[at+3]&3)+4*next.tone
    })
  }
  const fx=6032+(bus*3+slot)*12, beat=2992+458*drum+7*(step-1), point=1740+131*lane+2*(step-1)
  return <details className="projects" onToggle={e=>expand(e.currentTarget.open)}>
    <summary><span>Projects · SLP1</span> <strong>Composer</strong></summary>
    <div className="project-actions">
      {[
        {label:'Compose from mixer',file:'composer.slp',name:'My composition',fromMix:true},
        {label:'Open Composer demo',file:'composer.slp',name:'Composer 80'},
        {label:'Open Nine Six',file:'Nine-Six-120.slp',name:'Nine Six 120'},
        {label:'Open Nine Solo',file:'Nine-Solo-120.slp',name:'Nine Solo 120'},
      ].map(({label,file,name,fromMix})=><button key={label} className={fromMix?'primary':''} onClick={()=>attempt(async()=>{
        const response=await fetch(import.meta.env.BASE_URL+file)
        if(!response.ok) throw Error('Could not load '+file)
        await load(new Uint8Array(await response.arrayBuffer()),fromMix)
        rename(name)
      })}>{label}</button>)}
    </div>
    <div className="project-actions">
      <button onClick={()=>attempt(async()=>load(new Uint8Array(await (await fetch(import.meta.env.BASE_URL + 'example.slp')).arrayBuffer())))}>Open example</button>
      <label>Open .slp<input type="file" accept=".slp" onChange={e=>{
        const file=e.target.files?.[0]
        if(file)void attempt(async()=>load(new Uint8Array(await file.arrayBuffer())))
      }}/></label>
      {pair && <><button disabled={disabled} onClick={()=>attempt(()=>exchange(false))}>Read project</button>
        <button disabled={disabled||!record||sync.current?.pair!==pair} onClick={()=>attempt(()=>exchange(true))}>Send project to RAM</button></>}
    </div>
    <p aria-live="polite">{status}</p>
    <button onClick={()=>attempt(()=>list(files()))}>Show library</button>
    {library.map(k=><button key={k} onClick={()=>attempt(async()=>{await load(Uint8Array.from(atob(localStorage.getItem(prefix+k)!),c=>c.charCodeAt(0)));rename(k)})}>{k}</button>)}
    {record && <>
      <div className="project-actions">
        <input aria-label="Project name" value={name} maxLength={48} onChange={e=>rename(e.target.value)}/>
        <button disabled={!name.trim()} onClick={()=>attempt(()=>{
          localStorage.setItem(prefix+name,btoa(String.fromCharCode(...b)));list(files());say('Saved on this browser')
        })}>Save locally</button>
        <button onClick={()=>download(b,name+'.slp')}>Download .slp</button>
      </div>
      <div ref={editor} className="project-fields">
        {choice('Editor',editors,editors.indexOf(section),i=>tab(editors[i]))}
        {field('Tempo',36,30,240,true)}
        {choice('Mode',modes,composing?composerMode:b[16],mode=>{
          tab(mode===composerMode?'Performance':'Mix')
          edit(a=>changeMode(a,mode))
        })}
        {section==='Mix' && <>
          {choice('Tone',tones.map(h=>h+' Hz'),channel,setChannel)}
          {choice('Enabled',['Off','On'],b[at]&1,x=>edit(a=>{a[at]=(a[at]&~1)+x}))}
          {choice('Tuning',names,voice.tone,tone=>tune({tone}))}
          {choice('Octave',octaves.map(String),octaves.indexOf(voice.octave),i=>tune({octave:octaves[i]}))}
          {choice('Cents',trims.map(String),trims.indexOf(voice.cents),i=>tune({cents:trims[i]}))}
          {choice('Timbre',['Sine','Warm'],+voice.warm,i=>tune({warm:!!i}))}
          {field('Tone level',85+channel*6)}
          {field('Depth',86+channel*6)}
          {choice('Step',['500 ms','1 s','2 s','5 s'],b[at+3]&3,x=>edit(a=>{a[at+3]=(a[at+3]&~3)+x}))}
          {field('Pan',140+channel)}
          {field('Motion',149)}{field('Speed',150)}
          {field('Noise',151)}{field('Color',152)}{field('Delay',153)}
          {field('Feedback',154)}{field('Reverb',155)}{field('Decay',156)}
          {!composing && <>
          {moodLanes.slice(0,8).map((t,i)=>field(t,164+i))}
          {field('Solfeggio',356,0,100,true)}
          {[0,1].map(i=>field('Source '+(i+1),172+i,0,11,false,soundscapeSources.map(x=>x.id)))}
          {field('ENV A',174)}{field('ENV B',175)}{field('Cabin',176)}{field('Interaction',177)}
          </>}
        </>}
        {section==='Mood' && <>
          {['Mood','Energy','Density','Evolution'].map((t,i)=>field(t,180+i))}
          {moodLanes.map((t,i)=><div key={t}>{choice(t,moodLocks,b[184+i],mode=>{
            if(module) {
              worker.current?.terminate(); setUrl('')
              setRecord(projectEngine(module,record,instance.current).lock(i,mode))
            }
          })}</div>)}
        </>}
        {section==='Keys' && <>
          {keyScale && choice('Scale',scaleNames,scaleNames.indexOf(keyScale),
            i=>edit((_,d)=>d.setUint32(48,scaleIds[scaleNames[i]],true)))}
          {field('Timbre',60,0,5,true,keyTimbres)}{field('Octave',80,-1,1,true)}
          {field('Level',64,0,100,true)}{field('Sine',68,0,100,true)}
          {field('Attack ms',72,3,2000,true)}{field('Release ms',76,25,5000,true)}
          {field('Key index',52,0,26,true)}<button onClick={()=>render(b[52])}>Preview key</button>
          {keyScale && <output aria-label="Key tuning">{keyLabel(b[52],keyScale,v.getInt32(80,true))}</output>}
          {keyScale && !keyScale.startsWith('SOL-') && <small>For FM-1 firmware 0.4.0 or earlier, choose SOL-9 or SOL-6 before sending.</small>}
        </>}
        {(section==='Automation'||section==='Drums')&&choice('Step',Array.from({length:64},(_,i)=>String(i+1)),step-1,i=>cursor(i+1))}
        {section==='Automation' && <>
          {choice('Track',moodLanes.slice(0,9),lane,track)}
          {field('Level + 1 · 0 empty',point,0,101)}{field('Curve',point+1,0,4,false,['Step','Linear','Smooth','Exp','Log'])}
          {field('Length',1868+131*lane,1,64)}{field('Span',1869+131*lane,1,60)}{field('Sync',1870+131*lane,0,1)}
        </>}
        {section==='Drums' && <>
          {field('Length',laneOffset(drum)+448,1,64)}
          {field('Division',laneOffset(drum)+449,0,5,false,['1','2','3','4','6','8'])}
          {field('Direction',laneOffset(drum)+450,0,3,false,['Forward','Reverse','Ping-pong','Random'])}
          {field('Swing',laneOffset(drum)+452,0,50)}
          {field('Kit',5740,0,2,false,kits)}{field('Intensity',5741)}
          {choice('Drum',drums,drum,pad)}{choice('On',['Off','On'],+drumOn(b,drum,step-1),()=>edit(a=>toggleDrum(a,drum,step-1)))}{field('Velocity',beat+1,1)}
          {field('Chance',beat+2)}{field('Hits',beat+3,1,8)}{field('Protect',beat+6,0,1)}
        </>}
        {section==='FX' && <>
          {choice('Bus',rackBuses,bus,route)}{choice('Insert',['1','2','3'],slot,insert)}
          {field('Effect',fx,0,11,false,rackTypes)}{field('Mix',fx+1)}{field('Amount',fx+2)}{field('Bypass',fx+3,0,1)}
        </>}
        {section==='Arrangement' && <>
          {field('Scene seconds',20,1,120,true)}
          {choice('Scene',['1','2','3','4'],variant,select)}
          <button onClick={()=>edit(a=>{a.copyWithin(360+276*variant,84,360);a[32]|=1<<variant})}>Capture mix</button>
          <button disabled={!(b[32]&(1<<variant))} onClick={()=>edit(a=>{a.copyWithin(84,360+276*variant,636+276*variant)})}>Recall mix</button>
          <span>{inspectProject(b)?.events} events</span>
        </>}
      </div>
      {opened && composing && module && <Composer key={session} bytes={b} module={module} edit={edit} focus={focus} overdub={overdub}/>}
      <div className="project-actions">
        {choice('Render length',['5 s','15 s','60 s','5 min','10 min'],[5,15,60,300,600].indexOf(seconds),i=>duration([5,15,60,300,600][i]))}
        <button onClick={()=>render()}>Render WAV</button>
        {url&&<><audio controls src={url}/><a href={url} download={name+'.wav'}>Download WAV</a></>}
      </div>
    </>}
  </details>
}
