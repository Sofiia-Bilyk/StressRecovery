import {isCameraSignal} from '../../types/signal.ts'
import { useEffect, useRef } from 'react'

import * as echarts from 'echarts/core'
import { LineChart } from 'echarts/charts'
import {
  DataZoomComponent,
  GridComponent,
  MarkAreaComponent,
  TooltipComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

import type { Signal } from '../../types/signal'
import { signalLabels } from '../../config/signalLabels'
import { getSignalColor } from '../../config/signalColors'
import { formatElapsedTime, formatPreciseTime } from '../../utils/formatElapsedTime'

echarts.use([
  LineChart,
  GridComponent,
  MarkAreaComponent,
  TooltipComponent,
  DataZoomComponent,
  CanvasRenderer,
])

const chartGroups = new Map<string, Set<echarts.ECharts>>()

interface SignalChartProps {
  startMs?: number
  signal: Signal
  durationMs: number | null
  groupId: string
  resetVersion: number
  showPhases: boolean
  phases: {
    name: string
    startMs: number
    endMs: number
    color: string
  }[]
}

function getPhaseAtTime(
  timestampMs: number,
  phases: SignalChartProps['phases']
) {
  return phases.find(
    (phase) =>
      timestampMs >= phase.startMs &&
      timestampMs < phase.endMs
  )
}

function createPhaseAreas(phases: SignalChartProps['phases']) {
  return phases.map((phase) => [
    {
      name: phase.name,
      xAxis: phase.startMs,
      itemStyle: { color: phase.color, opacity: 0.08 },
    },
    { xAxis: phase.endMs },
  ])
}

export default function SignalChart({
  startMs=0,
  signal,
  durationMs,
  groupId,
  resetVersion,
  showPhases,
  phases,
}: SignalChartProps) {
  const chartRef = useRef<HTMLDivElement>(null)

  const channel = signal.channels[0]
  const color = getSignalColor(signal.type)
  const label = isCameraSignal(signal) ? channel.name : signalLabels[signal.type]

  useEffect(() => {
    const container = chartRef.current

    if (!container || !channel) return

    const chart = echarts.init(container, undefined, {
      renderer: 'canvas',
    })

    const data: [number,number|null][] = []
    signal.timestampsMs.forEach((time,index)=>{
      const previous=signal.timestampsMs[index-1]
      if(channel.id==='emg-rms' && time-previous>200)data.push([(time+previous)/2,null])
      data.push([time,channel.values[index]])
    })

    chart.setOption({
      animation: false,

      textStyle: {
        fontFamily: 'Inter Variable, sans-serif',
        color: '#64748B',
      },

      grid: {
        top: 30,
        right: 24,
        bottom: 50,
        left: 58,
      },

      tooltip: {
        renderMode:'richText',
        trigger: 'axis',
        confine: true,
        backgroundColor: '#FFFFFF',
        borderColor: '#E2E8E8',
        textStyle: {
          color: '#172B2B',
          fontSize: 12,
        },
        axisPointer: {
          type: 'line',
          snap: true,
          lineStyle: {
            color: '#64748B',
            type: 'dashed',
            width: 1,
          },
        },
        valueFormatter: (value: number | null) =>
          value == null ? 'Missing' : `${value} ${channel.unit}`,
      },

      dataZoom: [
        {
          type: 'inside',
          xAxisIndex: 0,
          filterMode: 'none',
          zoomOnMouseWheel: 'ctrl',
          moveOnMouseMove: true,
          moveOnMouseWheel: false,
          minValueSpan: 5000,
        },
      ],

      xAxis: {
        type: 'value',
        min: startMs,
        max: durationMs ?? 'dataMax',
        name: 'Elapsed time',
        nameLocation: 'middle',
        nameGap: 32,
        axisLabel: {
          formatter: formatElapsedTime,
          hideOverlap: true,
          fontSize: 11,
        },
        axisLine: {
          lineStyle: {
            color: '#E2E8E8',
          },
        },
        axisTick: { show: false },
        splitLine: { show: false },
      },

      yAxis: {
        type: 'value',
        scale: true,
        name: channel.unit,
        nameLocation: 'end',
        axisLabel: {
          fontSize: 11,
        },
        splitLine: {
          lineStyle: {
            color: '#E2E8E8',
            type: 'dashed',
          },
        },
        axisLine: { show: false },
        axisTick: { show: false },
      },

      series: [
        {
          name: label,
          type: 'line',
          data,
          showSymbol: data.length<120,
          smooth: false,
          markArea: {
            silent: true,
            label: { show: false },
            data: [],
          },
          connectNulls: false,
          lineStyle: {
            color,
            width: 1.7,
          },
          itemStyle: {
            color,
          },
        },
      ],
    })

    const group = chartGroups.get(groupId) ?? new Set<echarts.ECharts>()
    group.add(chart)
    chartGroups.set(groupId, group)

    const synchronizeZoom = () => {
      const options = chart.getOption()
      const zoom = (options.dataZoom as { start: number; end: number }[])[0]

      group.forEach((target) => {
        if (target === chart) return
        target.dispatchAction(
          { type: 'dataZoom', start: zoom.start, end: zoom.end },
          { silent: true }
        )
      })
    }

    chart.on('datazoom', synchronizeZoom)

    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) {
        event.stopPropagation()
      }
    }

    container.addEventListener('wheel', handleWheel, {
      capture: true,
      passive: true,
    })

    const clearLinkedTips = () => {
      group.forEach((target) => {
        if (target === chart) return
        target.dispatchAction({ type: 'updateAxisPointer', currTrigger: 'leave' })
        target.dispatchAction({ type: 'hideTip' })
      })
    }

    const synchronize = (event: { offsetX: number; offsetY: number }) => {
      const point = [event.offsetX, event.offsetY]
      if (!chart.containPixel({ gridIndex: 0 }, point)) {
        clearLinkedTips()
        return
      }

      const time = chart.convertFromPixel({ xAxisIndex: 0 }, event.offsetX)
      group.forEach((target) => {
        if (target === chart) return
        const x = target.convertToPixel({ xAxisIndex: 0 }, time)
        target.dispatchAction({ type: 'showTip', x, y: target.getHeight() / 2 })
      })
    }

    const renderer = chart.getZr()
    const resetZoom = () => {
      chart.dispatchAction({ type: 'dataZoom', start: 0, end: 100 })
    }

    renderer.on('dblclick', resetZoom)
    renderer.on('mousemove', synchronize)
    renderer.on('globalout', clearLinkedTips)

    const observer = new ResizeObserver(() => {
      chart.resize()
    })

    observer.observe(container)

    return () => {
      observer.disconnect()
      renderer.off('dblclick', resetZoom)
      renderer.off('mousemove', synchronize)
      renderer.off('globalout', clearLinkedTips)
      chart.off('datazoom', synchronizeZoom)
      container.removeEventListener('wheel', handleWheel, true)
      group.delete(chart)
      if (!group.size) chartGroups.delete(groupId)
      chart.dispose()
    }
  }, [signal, channel, color, label, durationMs, groupId,startMs])

  useEffect(() => {
    if (!chartRef.current) return

    const chart = echarts.getInstanceByDom(chartRef.current)
    chart?.setOption({
      xAxis: {
        axisPointer: {
          label: {
            formatter: ({ value }: { value: number }) => {
              const time = formatPreciseTime(value)
              const phase = showPhases
                ? getPhaseAtTime(value, phases)
                : undefined

              return phase ? `${time} · ${phase.name}` : time
            },
          },
        },
      },
      series: [
        {
          markArea: {
            data: showPhases ? createPhaseAreas(phases) : [],
          },
        },
      ],
    })
  }, [showPhases, phases, signal, durationMs, groupId])

  useEffect(() => {
    if (!resetVersion || !chartRef.current) return

    echarts.getInstanceByDom(chartRef.current)?.dispatchAction(
      { type: 'dataZoom', start: 0, end: 100 },
      { silent: true }
    )
  }, [resetVersion])

  if (!channel || signal.timestampsMs.length === 0) {
    return null
  }
  if (isCameraSignal(signal) && signal.type==='HR' && !channel.values.some(Number.isFinite)) {
    return <p className="mt-8 rounded-panel border border-border p-5 text-red-800">No usable heart rate estimates for this session. Check the camera signal and connection during calibration.</p>
  }

  return (
    <section className="mt-8">
      <div className="rounded-panel border border-border bg-background p-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span
              className="size-2.5 rounded-full"
              style={{ backgroundColor: color }}
            />
            <h2 className="text-base font-semibold">{label}</h2>
          </div>
          <div className="text-xs text-muted">
            {signal.deviceName ?? 'Unknown device'}
            <button className="ml-3 text-primary" onClick={()=>{
              const chart=chartRef.current&&echarts.getInstanceByDom(chartRef.current)
              if(!chart)return
              const link=document.createElement('a')
              link.download=signal.type+'.png'
              link.href=chart.getDataURL({pixelRatio:2,backgroundColor:'#fff'})
              link.click()
            }}>Download PNG</button>
            {signal.samplingRateHz !== null && (
              <span> · {signal.samplingRateHz} Hz</span>
            )}
          </div>
        </header>

        <div
          ref={chartRef}
          role="img"
          aria-label={`${label} over elapsed session time, in ${channel.unit}`}
          className="mt-4 h-[300px] w-full"
        />
      </div>
    </section>
  )
}
