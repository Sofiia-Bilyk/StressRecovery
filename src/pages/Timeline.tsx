import { Fragment, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, GripVertical, Plus, X } from 'lucide-react'
import { isRecovery, phase, templates, type Kind, type Phase } from '../lab/protocol'

interface Props {
  phases: Phase[]
  selected: number
  select: (index: number) => void
  insert: (index: number, item: Phase) => void
  move: (to: number, from?: number, changes?: Partial<Phase>) => void
  remove: (index: number) => void
  replace: (change: Partial<Phase>) => void
}

function tone(p: Phase) {
  if (isRecovery(p)) return 'bg-phase-recovery'
  if (p.kind === 'arithmetic') return 'bg-phase-stress'
  if (p.kind === 'baseline') return 'bg-phase-baseline'
  return 'bg-surface'
}

type Panel = { index: number, anchor: DOMRect, item?: Phase }

export default function Timeline({ phases, selected, select, insert, move, remove, replace }: Props) {
  const [panel, show] = useState<Panel>()
  const [drag, setDrag] = useState<number>()
  const [target, setTarget] = useState<number>()
  const dialog = useRef<HTMLDialogElement>(null)
  const strip = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = dialog.current
    if (!node || !panel) return
    node.showModal()
    const { anchor } = panel
    const left = Math.max(12, Math.min(anchor.x, innerWidth - node.offsetWidth - 12))
    const top = Math.max(12, Math.min(anchor.bottom + 8, innerHeight - node.offsetHeight - 12))
    node.style.left = left + 'px'
    node.style.top = top + 'px'
    return () => node.close()
  }, [panel])

  function reveal(index: number) {
    requestAnimationFrame(() => {
      const button = strip.current?.querySelectorAll<HTMLButtonElement>('.segment')[index]
      button?.focus({ preventScroll: true })
      button?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
  }

  function endDrag() {
    setDrag(undefined)
    setTarget(undefined)
  }

  function gap(index: number) {
    return <button className="timeline-add" data-target={target === index}
      aria-label={'Insert phase at position ' + (index+1)} title="Insert phase"
      onDragOver={e => { e.preventDefault(); setTarget(index) }}
      onClick={e => show({ index, anchor: e.currentTarget.getBoundingClientRect() })}>
      <Plus/>{!phases.length && 'Add first phase'}
    </button>
  }

  return <>
    <p className="mt-2 text-xs text-muted">Select a phase to edit, drag to reorder or use + to insert.</p>
    <div ref={strip} className="timeline-row" role="group" aria-label="Timeline phases"
      onDragOver={e => {
        if (drag === undefined) return
        e.preventDefault()
        const row = e.currentTarget
        const bounds = row.getBoundingClientRect()
        if (e.clientX < bounds.left + 36) row.scrollLeft -= 22
        if (e.clientX > bounds.right - 36) row.scrollLeft += 22
      }}
      onDrop={e => {
        e.preventDefault()
        if (drag !== undefined && target !== undefined) {
          const to = target > drag ? target - 1 : target
          move(to, drag)
          reveal(to)
        }
        endDrag()
      }}>
      {gap(0)}
      {phases.map((p,i) => <Fragment key={p.id}>
        <div className="timeline-card" style={{flexGrow:p.seconds}}
          onDragOver={e => {
            const box=e.currentTarget.getBoundingClientRect()
            setTarget(i + Number(e.clientX >= box.left + box.width/2))
          }}>
          <button className={'segment ' + tone(p)} draggable
            aria-label={'Edit phase ' + (i+1) + ' · ' + p.name}
            aria-pressed={selected === i} aria-haspopup="dialog"
            onDragStart={e => {
              e.dataTransfer.effectAllowed='move'
              e.dataTransfer.setData('text/plain',p.id)
              setDrag(i)
            }}
            onDragEnd={endDrag}
            onKeyDown={e => {
              if (!e.altKey || !['ArrowLeft','ArrowRight'].includes(e.key)) return
              e.preventDefault()
              const to=i+(e.key==='ArrowLeft'?-1:1)
              move(to,i)
              reveal(to)
            }}
            onClick={e => {
              select(i)
              show({index:i, anchor:e.currentTarget.getBoundingClientRect(), item:p})
            }}>
            <span className="flex items-center gap-1 text-muted"><GripVertical/>{i+1}</span>
            <strong>{p.name || 'Unnamed phase'}</strong>
            <span className="measurement">{p.seconds}s</span>
          </button>
          <button className="timeline-delete" title="Delete phase"
            aria-label={'Delete phase ' + (i+1) + ' · ' + p.name}
            onClick={() => remove(i)}><X/></button>
        </div>
        {gap(i+1)}
      </Fragment>)}
    </div>
    {panel && <dialog ref={dialog} aria-labelledby="phase-heading"
      className="fixed m-0 max-h-[90dvh] w-96 max-w-[calc(100vw-24px)] rounded-xl border border-border p-5 text-foreground shadow-xl backdrop:bg-black/10"
      onCancel={() => show(undefined)}
      onClick={e => {
        const b=e.currentTarget.getBoundingClientRect()
        if(e.clientX<b.left || e.clientX>b.right || e.clientY<b.top || e.clientY>b.bottom) show(undefined)
      }}>
      <div className="mb-4 flex items-center justify-between">
        <h2 id="phase-heading">{panel.item?'Edit phase ':'Insert at position '}{panel.index+1}</h2>
        <button aria-label="Close editor" onClick={()=>show(undefined)}><X/></button>
      </div>
      {panel.item ? <form className="space-y-3" onSubmit={e=>{
        e.preventDefault()
        const form=new FormData(e.currentTarget)
        const changes={name:String(form.get('name')).trim(),seconds:Number(form.get('seconds')),
          instructions:String(form.get('instructions')).trim()}
        const button=(e.nativeEvent as SubmitEvent).submitter
        const offset=Number(button?.dataset.move??0)
        if(offset) move(selected+offset,selected,changes)
        else replace(changes)
        show(undefined)
        reveal(selected+offset)
      }}>
        <label>Phase name<input required name="name" defaultValue={panel.item.name}/></label>
        <label>Duration in seconds<input type="number" min="1" max="86400" required name="seconds" defaultValue={panel.item.seconds}/></label>
        <label>Participant instructions<textarea rows={3} required name="instructions" defaultValue={panel.item.instructions}/></label>
        <div className="flex flex-wrap gap-2">
          <button className="primary mr-auto">Apply changes</button>
          <button aria-label="Move left" data-move="-1" disabled={!selected}><ArrowLeft/></button>
          <button aria-label="Move right" data-move="1" disabled={selected===phases.length-1}><ArrowRight/></button>
        </div>
      </form> : <div className="grid gap-1">
        {(Object.keys(templates) as Kind[]).map(kind=><button key={kind}
          onClick={()=>{insert(panel.index,phase(kind));show(undefined);reveal(panel.index)}}>
          <Plus/>{templates[kind][0]} <span className="ml-auto text-muted">{templates[kind][1]}s</span>
        </button>)}
      </div>}
    </dialog>}
  </>
}
