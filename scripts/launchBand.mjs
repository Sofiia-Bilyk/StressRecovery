import {spawn} from 'node:child_process'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {existsSync} from 'node:fs'

const python=join(homedir(),'anaconda3','python.exe')
const script=fileURLToPath(new URL('./band_direct.py',import.meta.url))
let active
export async function launchBand(req,res,next){
  if(req.url!=='/__band/launch')return next()
  const host=req.headers.host
  if(req.method!=='POST'||!/^((127\.0\.0\.1)|localhost):(4173|5173|5197)$/.test(host)||
    req.headers.origin!=='http://'+host||req.headers['x-baseline-band']!=='launch'||
    !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)){
    res.writeHead(403).end()
    return
  }
  if(process.platform!=='win32'||!existsSync(python)||!existsSync(script)){
    res.writeHead(503).end()
    return
  }
  // A just-disconnected reader can still be releasing the radio.
  if(active){
    await new Promise(resolve=>{
      const previous=active
      const timer=setTimeout(()=>{previous.off('close',finish);resolve()},750)
      function finish(){clearTimeout(timer);resolve()}
      previous.once('close',finish)
    })
  }
  if(!active){
    const child=spawn(python,['-E','-s','-B',script,req.headers.origin],{
      stdio:'ignore',windowsHide:true,
      env:{...process.env,PATH:join(homedir(),'anaconda3','Library','bin')+';'+process.env.PATH},
    })
    active=child
    child.on('error',()=>{active=null})
    child.on('close',()=>{if(active===child)active=null})
  }
  res.writeHead(204).end()
}
