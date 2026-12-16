import { useEffect, useRef } from 'react'

import * as echarts from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

import type { Signal } from '../../types/signal'
import { signalLabels } from '../../config/signalLabels'
import { getSignalColor } from '../../config/signalColors'
import { formatElapsedTime } from '../../utils/formatElapsedTime'

echarts.use([
  LineChart,
  GridComponent,
  TooltipComponent,
  CanvasRenderer,
])

const chartGroups = new Map<string, Set<echarts.ECharts>>()

interface SignalChartProps {
  signal: Signal
  durationMs: number | null
  groupId: string
}

export default function SignalChart({
  signal,
  durationMs,
  groupId,
}: SignalChartProps) {
  const chartRef = useRef<HTMLDivElement>(null)

  const channel = signal.channels[0]
  const color = getSignalColor(signal.type)
  const label = signalLabels[signal.type]

  useEffect(() => {
    const container = chartRef.current

    if (!container || !channel) return

    const chart = echarts.init(container, undefined, {
      renderer: 'canvas',
    })

    const data = signal.timestampsMs.map((time, index) => [
      time,
      channel.values[index],
    ])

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

      xAxis: {
        type: 'value',
        min: 0,
        max: durationMs ?? 'dataMax',
        name: 'Elapsed time',
        nameLocation: 'middle',
        nameGap: 32,
        axisLabel: {
          formatter: formatElapsedTime,
          hideOverlap: true,
          fontSize: 11,
        },
        axisPointer: {
          label: {
            formatter: ({ value }: { value: number }) =>
              formatElapsedTime(value),
          },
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
          showSymbol: false,
          smooth: false,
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
    renderer.on('mousemove', synchronize)
    renderer.on('globalout', clearLinkedTips)

    const observer = new ResizeObserver(() => {
      chart.resize()
    })

    observer.observe(container)

    return () => {
      observer.disconnect()
      renderer.off('mousemove', synchronize)
      renderer.off('globalout', clearLinkedTips)
      group.delete(chart)
      if (!group.size) chartGroups.delete(groupId)
      chart.dispose()
    }
  }, [signal, channel, color, label, durationMs, groupId])

  if (!channel || signal.timestampsMs.length === 0) {
    return null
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
