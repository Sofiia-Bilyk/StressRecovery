import {z} from 'zod'
import type {Observation} from '../webcam/v2/record'

const seconds=z.number().nonnegative()
const score=z.number().min(0).max(100).nullable()
const bpm=z.number().min(42).max(180).nullable()
// Whitelist the derived fields on both devices. Never serialize the worker result.
export const observation=z.object({
  time:seconds,windowStart:seconds,hr:bpm,raw:bpm,sqi:score,reason:z.string().max(200),
  wave:z.array(z.object({t:seconds,v:z.number()})).max(1000),
  beats:z.array(z.object({t:seconds,ms:z.number().positive()})).max(300),
  rmssd:seconds.nullable(),sdnn:seconds.nullable(),rr:z.number().min(6).max(30).nullable(),regularity:score,
}).refine(r=>r.windowStart<=r.time && (r.hr==null || r.time-r.windowStart>=9.99))

export function packet(r:Observation,epoch:number){
  const result=observation.safeParse(r)
  return result.success?{kind:'reading',epoch,value:result.data}:null
}
export const fromPhone=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('pong'),sent:seconds,at:seconds}),
  z.object({kind:z.literal('status'),message:z.string().max(400),startable:z.boolean(),mode:z.enum(['face','fingertip']).default('face')}),
  z.object({kind:z.literal('reading'),epoch:z.number().int(),value:observation}),
])
export const fromLaptop=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('finished')}),
  z.object({kind:z.literal('ping'),sent:seconds}),
  z.object({kind:z.literal('start'),epoch:z.number().int(),origin:z.number()}),
  z.object({kind:z.literal('pause')}),
])
