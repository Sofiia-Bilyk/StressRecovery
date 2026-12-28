import {Peer,type DataConnection} from 'peerjs'

// Only the random peer ID goes to signaling. The capability stays in the QR fragment.
export function invitation(){
  const bytes=crypto.getRandomValues(new Uint8Array(32))
  return crypto.randomUUID()+'.'+btoa(String.fromCharCode(...bytes)).replace(/=+$/,'')
}
export type Link={send:(data:unknown)=>void;close:()=>void}
export function link(token:string,host:boolean,ready:()=>void,receive:(data:unknown)=>void,lost:(reason:string)=>void):Link{
  const [id,secret]=token.split('.')
  const key=crypto.subtle.importKey('raw',Uint8Array.from(atob(secret),c=>c.charCodeAt(0)),'AES-GCM',false,['encrypt','decrypt'])
  const server=import.meta.env.VITE_PEER_HOST
  const peer=new Peer(host?id:crypto.randomUUID(),{
    ...(server?{host:server,port:Number(import.meta.env.VITE_PEER_PORT||443),secure:location.protocol==='https:'}:{}),
    config:{iceServers:[]},
  })
  let conn:DataConnection|undefined,closed=false,paired=false
  let sent=0,received=0,last=performance.now()
  let outgoing=Promise.resolve(),incoming=Promise.resolve()
  const timeout=window.setInterval(()=>{
    if(performance.now()-last>(paired?8000:host&&!conn?120000:25000)){
      fail(paired?'The other device stopped responding.':conn?'Direct connection timed out. Check local network access on both devices.':host?'QR code expired.':'Could not reach the laptop. Check the code and your internet connection.')
    }
    else if(paired)send(null)
  },2000)
  function close(){
    if(closed)return
    closed=true
    clearInterval(timeout)
    window.removeEventListener('pagehide',close)
    peer.destroy()
  }
  function fail(reason:string){
    if(closed)return
    close()
    lost(reason)
  }
  function send(payload:unknown){
    if(!conn?.open||closed)return
    outgoing=outgoing.then(async()=>{
      const iv=crypto.getRandomValues(new Uint8Array(12))
      const body=new TextEncoder().encode(JSON.stringify({host,seq:++sent,payload}))
      const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key,body)
      const packet=new Uint8Array(encrypted.byteLength+12)
      packet.set(iv)
      packet.set(new Uint8Array(encrypted),12)
      if(!closed)await conn?.send(packet.buffer)
    }).catch(()=>fail('Could not send data securely.'))
  }
  function attach(channel:DataConnection){
    if(conn||closed){channel.close();return}
    conn=channel
    last=performance.now()
    if(host)receive('connecting')
    channel.on('error',()=>fail('The direct connection failed. Check your Wi-Fi and local network permissions.'))
    channel.on('close',()=>fail(paired?'The other device closed the connection.':'Could not connect directly. Check that both devices are on the same private Wi-Fi.'))
    channel.on('open',()=>{if(!host)send('hello')})
    channel.on('data',packet=>{
      incoming=incoming.then(async()=>{
        if(!(packet instanceof ArrayBuffer)||packet.byteLength>160000)throw Error()
        const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:packet.slice(0,12)},await key,packet.slice(12))
        if(closed)return
        const msg=JSON.parse(new TextDecoder().decode(raw))
        if(msg.host!==!host||msg.seq!==++received)throw Error()
        last=performance.now()
        if(!paired){
          if(msg.payload!==(host?'hello':'welcome'))throw Error()
          paired=true
          if(host){send('welcome');receive('paired')}
          peer.disconnect()
          if(!host)ready()
        }else if(msg.payload!==null)receive(msg.payload)
      }).catch(()=>fail('Pairing verification failed.'))
    })
  }
  peer.on('error',error=>{
    if(error.type==='peer-unavailable')fail('The laptop is no longer waiting for this code.')
    else if(error.type==='webrtc')fail('The browser could not connect directly. Check local network permissions.')
    else fail('Pairing service unavailable ('+error.type+'). Check your internet connection.')
  })
  peer.on('connection',c=>host?attach(c):c.close())
  peer.on('open',()=>{
    if(host)ready()
    else attach(peer.connect(id,{reliable:true}))
  })
  window.addEventListener('pagehide',close)
  return {send,close}
}
