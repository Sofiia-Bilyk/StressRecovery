import type { Signal } from '../types/signal'

export function isPico(signal:Signal){
  return signal.type==='EDA' && signal.method==='laboratory-sensor' && signal.channels[1]?.id==='adc'
}

// Calibration from the participant's Pico-GSR monitor, specific to this setup.
export function conductance(counts:number) {
  return counts>=657 && counts<=24759 ? 5*(43368.28-counts)/(counts+21762.17) : null
}

export function edaSignal(sessionId:string):Signal {
  return {
    id:crypto.randomUUID(),sessionId,type:'EDA',method:'laboratory-sensor',
    deviceName:'Pico GSR · GP26',samplingRateHz:20,isProcessed:true,timestampsMs:[],
    processingDescription:'Estimated µS = 5 × (43368.28 − counts)/(counts + 21762.17), valid from 657 to 24759 counts. Nominal 20 Hz. Pico timestamps aligned to browser receipt, pauses excluded.',
    channels:[
      {id:'EDA',name:'Skin conductance',unit:'µS',values:[],quality:[]},
      {id:'adc',name:'Raw sensor',unit:'counts',values:[]},
    ],
  }
}

export function appendReading(signal:Signal,t:number,v:number){
  if(t<0 || t<=(signal.timestampsMs.at(-1)??-1))return
  const g=conductance(v)
  signal.timestampsMs.push(t)
  signal.channels[0].values.push(g)
  signal.channels[0].quality!.push(g===null?'missing':'good')
  signal.channels[1].values.push(v)
}

interface Port {
  open(options:{baudRate:number}):Promise<void>
  close():Promise<void>
  readable:ReadableStream<Uint8Array>
  writable:WritableStream<Uint8Array>
}
interface Serial {
  requestPort(options:{filters:{usbVendorId:number,usbProductId:number}[]}):Promise<Port>
}
export function serial(){
  return (navigator as Navigator & {serial?:Serial}).serial
}

const program=`import machine,time
gsr_adc=machine.ADC(machine.Pin(26))
gsr_t=time.ticks_ms()
print("GSR_START")
while time.ticks_diff(time.ticks_ms(),gsr_t)<1800000:
    gsr_total=0
    for gsr_i in range(10):
        gsr_total+=gsr_adc.read_u16()
        time.sleep_ms(5)
    print("GSR,%d,%d"%(time.ticks_diff(time.ticks_ms(),gsr_t),gsr_total//10))
print("GSR_END")
`
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms))

export async function streamPico(abort:AbortSignal, sample:(at:number,v:number)=>void){
  const port=await serial()!.requestPort({filters:[{usbVendorId:0x2e8a,usbProductId:5}]})
  if(abort.aborted)return
  await port.open({baudRate:115200})
  const reader=port.readable.getReader()
  const writer=port.writable.getWriter()
  const encoder=new TextEncoder(),decoder=new TextDecoder()
  const send=(s:string)=>writer.write(encoder.encode(s))
  const cancel=()=>{void reader.cancel().catch(()=>{})}
  abort.addEventListener('abort',cancel)
  let timer=0,entered=false
  try{
    if(abort.aborted)return
    await wait(160)
    if(abort.aborted)return
    await send('\r\x03\x03')
    await wait(130)
    await send('\x02')
    await wait(120)
    if(abort.aborted)return
    await send('\r\x01')
    entered=true
    let text='',ready=false,last=-1,offset=Infinity
    const watchdog=()=>{
      window.clearTimeout(timer)
      timer=window.setTimeout(cancel,5000)
    }
    watchdog()
    while(!abort.aborted){
      const {value,done}=await reader.read()
      if(done)break
      text+=decoder.decode(value,{stream:true})
      if(!ready){
        if(text.includes('raw REPL; CTRL-B to exit') && text.trimEnd().endsWith('>')){
          ready=true
          text=''
          for(let i=0;i<program.length&&!abort.aborted;i+=128){
            await send(program.slice(i,i+128))
            await wait(15)
          }
          if(!abort.aborted)await send('\x04')
          watchdog()
        }
      }else{
        const lines=text.split('\n')
        text=lines.pop()!
        const pending=[]
        for(const line of lines){
          if(/GSR_END|Traceback|Error:/.test(line))throw Error('Pico stopped')
          const match=/^GSR,(\d+),(\d+)$/.exec(line.trim())
          if(!match)continue
          const t=Number(match[1]),v=Number(match[2])
          if(t<=last||t>1810000||v>65535)continue
          last=t
          pending.push({t,v})
        }
        if(pending.length){
          watchdog()
          offset=Math.min(offset,performance.now()-last)
          for(const {t,v} of pending)sample(t+offset,v)
        }
      }
      if(text.length>4096)text=text.slice(-256)
    }
  }finally{
    clearTimeout(timer)
    abort.removeEventListener('abort',cancel)
    if(entered){
      try{await send('\x03\x03');await wait(110);await send('\x02')}catch{ /* unplugged */ }
    }
    writer.releaseLock()
    reader.releaseLock()
    await port.close().catch(()=>{})
  }
}
