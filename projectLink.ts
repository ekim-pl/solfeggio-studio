// SPDX-License-Identifier: MIT
import { frame, queryDevice, type Pair } from './link.js'
import { inspectProject } from './project.js'

export async function exchangeProject(pair: Pair, signal: AbortSignal, send?: Uint8Array, revision = 0) {
  const bytes = send ?? new Uint8Array(14956)
  if (send && !inspectProject(send)) throw Error('Invalid project.')
  const id = crypto.getRandomValues(new Uint8Array(1))[0] & 127
  for (let off=0; off<bytes.length; off+=96) {
    if (signal.aborted) throw Error('Disconnected.')
    const i=off/96, n=Math.min(96,bytes.length-off)
    const args=[i&127,i>>7,...Array.from({length:5},(_,k)=>(revision>>>(7*k))&127)]
    if (send) for (const b of bytes.subarray(off,off+n)) args.push(b&15,b>>4)
    const request=frame(send?11:10,id,args,3)
    revision=await queryDevice(pair,signal,request,d=>{
      if (d.length<19 || !request.slice(0,7).every((v,k)=>d[k]===v) || d[7]!==12 ||
          d[8]!==id || d[9]!==args[0] || d[10]!==args[1] || d[d.length-1]!==247 ||
          (d.slice(1,-1).reduce((a,b)=>a+b,0)&127)) return null
      if (d[11]) throw Error(d[11]===1?'Project changed. Read again.':d[11]===2?'Stop playback and wait for any active transfer to finish.':'Invalid project.')
      if (d.length!==19+(send?0:2*n)) return null
      if (!send) for(let j=0;j<n;j++) {
        if ((d[17+2*j]|d[18+2*j])>15) throw Error('Invalid project packet.')
        bytes[off+j]=d[17+2*j]|d[18+2*j]<<4
      }
      return d.slice(12,17).reduceRight((a,b)=>a*128+b,0)
    },'No project reply. Check GLO, USB and firmware 0.2.8 or later.')
  }
  if (!inspectProject(bytes)) throw Error('Incomplete project.')
  return {bytes,revision}
}
