import { useEffect, useRef, useState } from 'react'
import {
  VictoryAxis,
  VictoryBar,
  VictoryChart,
  VictoryLabel,
  VictoryLine,
  VictoryScatter,
  VictoryVoronoiContainer,
} from 'victory'

// Colors are CSS variables (see index.css), so charts follow light/dark mode
// without re-rendering.
export const SERIES = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)']

const font = { fontFamily: 'inherit', fontSize: 12 }
const axisStyle = {
  axis: { stroke: 'var(--border)' },
  ticks: { stroke: 'none' },
  tickLabels: { ...font, fill: 'var(--muted)', padding: 6 },
  grid: { stroke: 'none' },
}
const gridAxisStyle = {
  ...axisStyle,
  axis: { stroke: 'none' },
  grid: { stroke: 'var(--border)', strokeDasharray: '2 4' },
}

// Victory scales its SVG to fit, which shrinks text on small screens.
// Measuring the container and passing a real width keeps text at 12px.
function useWidth() {
  const ref = useRef(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, width]
}

// A y-axis top and whole-number ticks that suit small counts.
function countScale(max) {
  const step = Math.max(1, Math.ceil(max / 4))
  const top = step * Math.max(1, Math.ceil(max / step))
  const ticks = []
  for (let v = 0; v <= top; v += step) ticks.push(v)
  return { top, ticks }
}

// 'YYYY-MM-DD' as a local date (new Date('YYYY-MM-DD') would be UTC midnight).
const parseDay = (s) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const shortDate = (s) =>
  parseDay(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const longDate = (s) =>
  parseDay(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })

function Legend({ items }) {
  return (
    <ul className="chart-legend">
      {items.map((s) => (
        <li key={s.label}>
          <span className="swatch" style={{ background: s.color }} aria-hidden="true" />
          {s.label}
        </li>
      ))}
    </ul>
  )
}

function DataTable({ columns, rows }) {
  return (
    <details className="chart-table">
      <summary>Show as table</summary>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((cell, j) =>
                  j === 0 ? (
                    <th key={j} scope="row">
                      {cell}
                    </th>
                  ) : (
                    <td key={j}>{cell}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

// Daily counts for one or more series: [{ label, color, data: [{ date, count }] }].
export function TimeSeriesChart({ series, height = 240, title }) {
  const [ref, width] = useWidth()
  const [active, setActive] = useState(null)
  const justActivated = useRef(false)
  const dates = series[0]?.data.map((d) => d.date) ?? []
  const n = dates.length
  const { top, ticks } = countScale(
    Math.max(0, ...series.flatMap((s) => s.data.map((d) => d.count))),
  )
  const padding = { top: 12, right: 16, bottom: 32, left: 36 }
  const tickCount = Math.max(2, Math.min(n, Math.floor(width / 90) || 2))
  const xTicks = [
    ...new Set(
      Array.from({ length: tickCount }, (_, i) => Math.round((i * (n - 1)) / (tickCount - 1))),
    ),
  ]
  const plotWidth = width - padding.left - padding.right
  const activeX = active === null ? 0 : padding.left + (n > 1 ? (active / (n - 1)) * plotWidth : 0)

  return (
    <figure className="chart" aria-label={title}>
      {series.length > 1 && <Legend items={series} />}
      <div className="chart-plot" ref={ref} onMouseLeave={() => setActive(null)}>
        {width > 0 && n > 0 && (
          <VictoryChart
            width={width}
            height={height}
            padding={padding}
            domain={{ x: [0, Math.max(1, n - 1)], y: [0, top] }}
            containerComponent={
              <VictoryVoronoiContainer
                voronoiDimension="x"
                voronoiBlacklist={['crosshair', /^marker/]}
                onActivated={(points) => {
                  justActivated.current = true
                  queueMicrotask(() => (justActivated.current = false))
                  setActive(points[0]?.x ?? null)
                }}
                // Victory also reports the previous point as deactivated when
                // moving between points; only clear when the pointer leaves.
                onDeactivated={() => !justActivated.current && setActive(null)}
              />
            }
          >
            <VictoryAxis
              tickValues={xTicks}
              tickFormat={(i) => (dates[i] ? shortDate(dates[i]) : '')}
              style={axisStyle}
            />
            <VictoryAxis dependentAxis tickValues={ticks} style={gridAxisStyle} />
            {active !== null && (
              <VictoryLine
                name="crosshair"
                data={[
                  { x: active, y: 0 },
                  { x: active, y: top },
                ]}
                style={{ data: { stroke: 'var(--muted)', strokeWidth: 1, strokeDasharray: '3 3' } }}
              />
            )}
            {series.map((s) => (
              <VictoryLine
                key={s.label}
                data={s.data.map((d, i) => ({ x: i, y: d.count }))}
                interpolation="linear"
                style={{ data: { stroke: s.color, strokeWidth: 2 } }}
              />
            ))}
            {active !== null &&
              series.map((s, k) => (
                <VictoryScatter
                  key={`marker-${s.label}`}
                  name={`marker${k}`}
                  data={[{ x: active, y: s.data[active]?.count ?? 0 }]}
                  size={4.5}
                  style={{ data: { fill: s.color, stroke: 'var(--surface)', strokeWidth: 2 } }}
                />
              ))}
          </VictoryChart>
        )}
        {active !== null && dates[active] && (
          <div
            className={`chart-tooltip${activeX > width / 2 ? ' left' : ''}`}
            style={{ left: activeX, top: padding.top }}
            role="status"
          >
            <strong>{longDate(dates[active])}</strong>
            {series.map((s) => (
              <span key={s.label}>
                <span className="swatch" style={{ background: s.color }} aria-hidden="true" />
                {s.label} <b>{s.data[active]?.count ?? 0}</b>
              </span>
            ))}
          </div>
        )}
      </div>
      <DataTable
        columns={['Date', ...series.map((s) => s.label)]}
        rows={dates.map((d, i) => [longDate(d), ...series.map((s) => s.data[i].count)])}
      />
    </figure>
  )
}

// Vertical bars with the value printed on each bar: [{ label, value }].
export function ColumnChart({
  data,
  height = 220,
  title,
  color = SERIES[0],
  valueLabel = 'Count',
}) {
  const [ref, width] = useWidth()
  const { top, ticks } = countScale(Math.max(0, ...data.map((d) => d.value)))
  return (
    <figure className="chart" aria-label={title}>
      <div className="chart-plot" ref={ref}>
        {width > 0 && (
          <VictoryChart
            width={width}
            height={height}
            padding={{ top: 20, right: 16, bottom: 32, left: 36 }}
            domain={{ y: [0, top] }}
            domainPadding={{ x: Math.min(48, width / (data.length * 2)) }}
          >
            <VictoryAxis style={axisStyle} />
            <VictoryAxis dependentAxis tickValues={ticks} style={gridAxisStyle} />
            <VictoryBar
              data={data.map((d) => ({ x: d.label, y: d.value }))}
              barRatio={0.6}
              cornerRadius={{ top: 4 }}
              labels={({ datum }) => (datum.y > 0 ? datum.y : '')}
              labelComponent={<VictoryLabel style={{ ...font, fill: 'var(--text)' }} dy={-2} />}
              style={{ data: { fill: color } }}
            />
          </VictoryChart>
        )}
      </div>
      <DataTable columns={['', valueLabel]} rows={data.map((d) => [d.label, d.value])} />
    </figure>
  )
}

// Horizontal bars for a ranking (largest first): [{ label, value }].
export function RankingChart({ data, title, color = SERIES[0], valueLabel = 'Count' }) {
  const [ref, width] = useWidth()
  const clip = (s) => (s.length > 18 ? `${s.slice(0, 17)}…` : s)
  const labelWidth = Math.min(140, 16 + 7 * Math.max(...data.map((d) => clip(d.label).length), 4))
  const rowHeight = 30
  const height = data.length * rowHeight + 24
  const max = Math.max(1, ...data.map((d) => d.value))
  // Victory draws the first category at the bottom; reverse so #1 is on top.
  const rows = [...data].reverse().map((d) => ({ x: clip(d.label), y: d.value, full: d.label }))
  return (
    <figure className="chart" aria-label={title}>
      <div className="chart-plot" ref={ref}>
        {width > 0 && data.length > 0 && (
          <VictoryChart
            horizontal
            width={width}
            height={height}
            padding={{ top: 8, right: 40, bottom: 16, left: labelWidth }}
            domain={{ y: [0, max] }}
            domainPadding={{ x: rowHeight / 2 }}
          >
            <VictoryAxis style={{ ...axisStyle, axis: { stroke: 'var(--border)' } }} />
            <VictoryBar
              data={rows}
              barWidth={14}
              cornerRadius={{ top: 4 }}
              labels={({ datum }) => datum.y}
              labelComponent={<VictoryLabel style={{ ...font, fill: 'var(--text)' }} dx={4} />}
              style={{ data: { fill: color } }}
            />
          </VictoryChart>
        )}
      </div>
      <DataTable columns={['', valueLabel]} rows={data.map((d) => [d.label, d.value])} />
    </figure>
  )
}

export function StatTiles({ items }) {
  return (
    <dl className="stat-tiles">
      {items.map((t) => (
        <div key={t.label} className="stat-tile">
          <dt>{t.label}</dt>
          <dd>{t.value}</dd>
          {t.note && <span className="muted small">{t.note}</span>}
        </div>
      ))}
    </dl>
  )
}

export const WINDOWS = [7, 30, 90]

export function WindowPicker({ days, onChange }) {
  return (
    <div className="segmented" role="group" aria-label="Time range">
      {WINDOWS.map((d) => (
        <button
          key={d}
          type="button"
          className={d === days ? 'active' : ''}
          aria-pressed={d === days}
          onClick={() => onChange(d)}
        >
          {d} days
        </button>
      ))}
    </div>
  )
}
