import './BarChartRace.css'
import { Icon } from '../../components/Icon'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Selection, BaseType } from 'd3-selection'
import type { Transition } from 'd3-transition'
import * as d3 from './d3.ts'
import { getAgentColorScale, isEmphasized } from './colors'
import type { Series } from './AgentsView'

interface Bar { name: string; value: number; dateValue: string | number }
interface RankedBar extends Bar { rank: number }
type Group = Selection<SVGGElement, unknown, HTMLElement, unknown>
type AnyTransition = Transition<BaseType, unknown, BaseType, unknown>

// run tokens of animations that were stopped (unmount, new run)
const cancelled = new Set<string>()
// value labels drawn inside their bar (white, right-aligned)
const insideBar = new WeakMap<Element, boolean>()

async function drawChart({
    id,
    data,
    dateValues,
    runToken,
    containerWidth,
    onDone,
    allNames,
}: {
    id: string
    data: Series[]
    dateValues: (string | number)[]
    runToken: string
    containerWidth: number
    onDone?: () => void
    allNames?: string[]
}) {
    if (!id || !data || !dateValues || data.length === 0 || (dateValues?.length || 0) === 0) {
        if (onDone) onDone()
        return
    }

    // names left of the bars, values at their end
    const margin = { top: 24, right: 16, bottom: 24, left: 52 }
    const barHeight = 24
    const barGap = 8
    const width = Math.max(320, containerWidth || (Math.max(document.documentElement.clientWidth || 0, window.innerWidth || 0) * 0.9))
    const height = (barHeight + barGap) * data.length + margin.top + margin.bottom + 40

    // Clear previous render
    d3.select(`#${id}`).selectAll('*').remove()

    const svg = d3
        .select(`#${id}`)
        .append('svg')
        .attr('width', width)
        .attr('height', height)

    const root: Group = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`)

    // Offscreen text for measuring value label width
    const measureTextEl = svg
        .append('text')
        .attr('x', -9999)
        .attr('y', -9999)
        .style('opacity', 0)
        .style('font', '500 13px var(--sans-serif)')

    const textWidthWithFont = (s: string, font: string) => {
        measureTextEl.style('font', font).text(s)
        const node = measureTextEl.node()
        try {
            return node?.getComputedTextLength?.() || (s?.length || 0) * 7
        } catch {
            return (s?.length || 0) * 7
        }
    }
    const valueTextWidth = (s: string) => textWidthWithFont(s, '500 13px var(--sans-serif)')

    const caption = svg
        .append('text')
        .attr('id', 'caption')
        .attr('x', width - margin.right)
        .attr('y', 18)
        .attr('text-anchor', 'end')
        .style('font', `600 14px var(--sans-serif)`)
        .style('fill', '#495057')
        .style('font-variant-numeric', 'tabular-nums')

    // Tooltip and highlighting (zielbild-v3.md §3.6): hover or tap a bar
    const tip = d3.select(`#${id}`).append('div').attr('class', 'bcr-tip').style('display', 'none')
    let pinned: string | null = null
    const highlight = (name: string | null) => {
        root.selectAll<SVGRectElement, RankedBar>('rect.bar').attr('opacity', d => (!name || d.name === name ? 1 : 0.25))
        root.selectAll<SVGTextElement, RankedBar>('text.name, text.value').attr('opacity', d => (!name || d.name === name ? 1 : 0.35))
        const bar = name ? root.selectAll<SVGRectElement, RankedBar>('rect.bar').filter(d => d.name === name) : null
        const d = bar?.datum()
        if (!d) { tip.style('display', 'none'); return }
        tip.style('display', 'block')
            .style('top', `${margin.top + d.rank * (barHeight + barGap) + barHeight + 4}px`)
            .style('left', `${Math.min(Math.max(8, margin.left + x(d.value) - 80), width - 190)}px`)
            .html('')
        tip.append('div').attr('class', 'bcr-tip-head').text(`${d.name}: ${formatValue(d.value)} Punkte`)
        tip.append('div').text(`Platz ${d.rank + 1} · ${d.dateValue}`)
    }

    // Shared color palette per name — use allNames (full set) so colors stay
    // consistent with the legend even when only a subset of agents is drawn
    const names = data.map(d => d.name)
    const color = getAgentColorScale(allNames || names)

    const frames = buildFrames(data, dateValues)
    if (frames.length === 0) { if (onDone) onDone(); return }

    // X scale domain across all frames for stability
    const globalMax = d3.max(frames.flat(), d => d.value) || 0
    const x = d3.scaleLinear().domain([0, globalMax]).range([0, width - margin.left - margin.right - 36])

    // Initialize with zero-width bars in initial rank
    const initial = rankFrame(frames[0]).map(d => ({ ...d, value: 0 }))
    update(root, initial)
    caption.text(frames[0][0]?.dateValue ?? '')

    const duration = 600
            for (const frameRaw of frames) {
                if (runToken && cancelled.has(runToken)) { if (onDone) onDone(); return }
                const frame = rankFrame(frameRaw)
                const t = svg.transition().duration(duration).ease(d3.easeCubicInOut) as unknown as AnyTransition
                caption.transition(t).text(frame[0]?.dateValue ?? '')
                update(root, frame, t)
                try {
                    await t.end()
                } catch {
                    // Transition was likely interrupted due to cleanup/HMR; exit quietly
                    if (onDone) onDone();
                    return
                }
            }
            if (onDone) onDone()

    function rankFrame(frame: Bar[]): RankedBar[] {
        const sorted = [...frame].sort((a, b) => d3.descending(a.value, b.value))
        return sorted.map((d, i) => ({ ...d, rank: i }))
    }

        function update(g: Group, frame: RankedBar[], transition?: AnyTransition) {
            // Bars
            const barsSel = g.selectAll<SVGRectElement, RankedBar>('rect.bar').data(frame, d => d.name)
            const bars = barsSel
                .join(
                    enter =>
                        enter
                            .append('rect')
                            .attr('class', 'bar')
                            .attr('rx', 4)
                            .attr('ry', 4)
                            .attr('fill', d => color(d.name))
                            .style('cursor', 'pointer')
                            .on('pointerenter', (_e, d) => { if (!pinned) highlight(d.name) })
                            .on('pointerleave', () => { if (!pinned) highlight(null) })
                            .on('click', (_e, d) => { pinned = pinned === d.name ? null : d.name; highlight(pinned) })
                            .attr('y', d => d.rank * (barHeight + barGap))
                            .attr('x', 0)
                            .attr('height', barHeight)
                            .attr('width', 0),
                    update => update,
                    exit => exit.transition(transition || (d3.transition().duration(300) as unknown as AnyTransition)).attr('width', 0).remove()
                )

            if (transition) {
                bars.transition(transition)
                    .attr('y', d => d.rank * (barHeight + barGap))
                    .attr('width', d => x(d.value))
            } else {
                bars
                    .attr('y', d => d.rank * (barHeight + barGap))
                    .attr('width', d => x(d.value))
            }

            // Name labels
        const labelsSel = g.selectAll<SVGTextElement, RankedBar>('text.name').data(frame, d => d.name)
            const labels = labelsSel
                .join(
                    enter =>
                        enter
                            .append('text')
                            .attr('class', 'name')
                .attr('x', -8)
                            .attr('y', d => d.rank * (barHeight + barGap) + barHeight / 2)
                            .attr('dy', '0.35em')
                .attr('text-anchor', 'end')
                            .style('font', d => `${isEmphasized(d.name) ? 700 : 500} 13px var(--sans-serif)`)
                            .style('fill', d => (isEmphasized(d.name) ? color(d.name) : '#495057'))
                            .style('pointer-events', 'none')
                            .text(d => d.name),
                    update => update,
                    exit => exit.remove()
                )

            if (transition) {
                labels.transition(transition)
            .attr('y', d => d.rank * (barHeight + barGap) + barHeight / 2)
            .attr('x', -8)
            } else {
                labels
            .attr('y', d => d.rank * (barHeight + barGap) + barHeight / 2)
            .attr('x', -8)
            }

            // Value labels at end of bar
            const valuesSel = g.selectAll<SVGTextElement, RankedBar>('text.value').data(frame, d => d.name)
            const values = valuesSel
                .join(
                    enter =>
                        enter
                            .append('text')
                            .attr('class', 'value')
                            .attr('x', d => x(d.value) + 8)
                            .attr('y', d => d.rank * (barHeight + barGap) + barHeight / 2)
                            .attr('dy', '0.35em')
                            .attr('text-anchor', 'start')
                            .style('font', '500 13px var(--sans-serif)')
                            .style('fill', '#111')
                            .style('font-variant-numeric', 'tabular-nums')
                            .style('pointer-events', 'none')
                            .text(d => formatValue(d.value)),
                    update => update,
                    exit => exit.remove()
                )

            if (transition) {
                values.transition(transition)
                    .attr('x', function (this: SVGTextElement, d) {
                        const w = x(d.value)
                        const s = formatValue(d.value)
                        const valW = valueTextWidth(s)
                        const canInside = w > valW + 16
                        insideBar.set(this, !!canInside)
                        return canInside ? w - 8 : w + 6
                    })
                    .attr('y', d => d.rank * (barHeight + barGap) + barHeight / 2)
                    .attr('text-anchor', function (this: SVGTextElement) { return insideBar.get(this) ? 'end' : 'start' })
                    .style('fill', function (this: SVGTextElement) { return insideBar.get(this) ? '#fff' : '#111' })
                    .tween('text', function (this: SVGTextElement, d) {
                        const el = this
                        const i = d3.interpolateNumber(parseFloat(el.textContent ?? '') || 0, d.value)
                        return (t: number) => {
                            el.textContent = formatValue(i(t))
                        }
                    })
            } else {
                values
                    .attr('x', function (this: SVGTextElement, d) {
                        const w = x(d.value)
                        const s = formatValue(d.value)
                        const valW = valueTextWidth(s)
                        const canInside = w > valW + 16
                        insideBar.set(this, !!canInside)
                        return canInside ? w - 8 : w + 6
                    })
                    .attr('y', d => d.rank * (barHeight + barGap) + barHeight / 2)
                    .attr('text-anchor', function (this: SVGTextElement) { return insideBar.get(this) ? 'end' : 'start' })
                    .style('fill', function (this: SVGTextElement) { return insideBar.get(this) ? '#fff' : '#111' })
                    .text(d => formatValue(d.value))
            }
        }

    function buildFrames(data: Series[], dateValues: (string | number)[]): Bar[][] {
        const frames: Bar[][] = []
        for (let i = 0; i < dateValues.length; i++) {
            frames.push(
                data.map(d => ({
                    name: d.name,
                    value: d.values[i] ?? 0,
                    dateValue: dateValues[i],
                }))
            )
        }
        return frames
    }

    function formatValue(v: number) {
        return Math.round(v).toString()
    }
}

function BarChartRace(props: { id?: string; data: Series[]; dateValues: (string | number)[]; allNames?: string[] }) {
    const runRef = useRef(0)
    const containerRef = useRef<HTMLDivElement>(null)
    const [runKey, setRunKey] = useState(0)
    const [isRunning, setIsRunning] = useState(false)
    const [isFading, setIsFading] = useState(false)

    useEffect(() => {
        if (!runKey) return
        runRef.current += 1
        const token = `${props.id || 'running-points-chart'}::${runRef.current}`
        const containerId = props.id || 'running-points-chart'
        // Clear any previous render
        d3.select(`#${containerId} svg`).interrupt().remove()

        const cw = containerRef.current?.clientWidth || (Math.max(document.documentElement.clientWidth || 0, window.innerWidth || 0) * 0.9)
    setIsRunning(true)
    drawChart({ id: containerId, data: props.data || [], dateValues: props.dateValues || [], runToken: token, containerWidth: cw, onDone: () => { setIsRunning(false); setIsFading(false) }, allNames: props.allNames })

        return () => {
            // Cancel and cleanup
            cancelled.add(token)
            d3.select(`#${containerId} svg`).interrupt().remove()
        }
    }, [props.id, props.data, props.dateValues, runKey])

    // Overlay play button styles (transparent triangle, no background)
    const overlayBtnStyle: CSSProperties = {
        background: 'transparent',
        border: 'none',
        padding: 0,
        lineHeight: 0,
        cursor: 'pointer',
        transition: 'opacity .4s ease',
        opacity: isFading ? 0 : 1,
        pointerEvents: isFading ? 'none' : 'auto',
        outline: 'none',
    }

    // Predict height for centering overlay before render
    const barHeight = 24, barGap = 8, marginTop = 24, marginBottom = 24
    const predictedHeight = (barHeight + barGap) * (props.data?.length || 0) + marginTop + marginBottom + 40
    const canRun = (props.data && props.data.length > 0) && (props.dateValues && props.dateValues.length > 0)

    const start = () => {
        if (isRunning || isFading || !canRun) return
        setIsFading(true)
        // Kick off run after fade starts; overlay remains until fade completes
        setTimeout(() => setRunKey(k => (k || 0) + 1), 60)
    }

    return (
        <div style={{ position: 'relative', width: '100%', minHeight: Math.max(240, predictedHeight) }}>
            {/* before the first run: a large play button over the empty chart;
                afterwards a small one in the corner, so the bars stay reachable */}
            {!runKey && (!isRunning || isFading) && (
                <button
                    style={{
                        ...overlayBtnStyle,
                        position: 'absolute',
                        top: '50%',
                        left: '50%',
                        transform: 'translate(-50%, -50%)',
                        zIndex: 2,
                    }}
                    onClick={start}
                    aria-label="Start animation"
                    title={"Start animation"}
                >
                    <svg width="120" height="120" viewBox="0 0 160 160" role="img" aria-hidden="true">
                        <polygon
                            points="55,40 120,80 55,120"
                            fill="none"
                            stroke={canRun ? 'rgba(0,0,0,0.55)' : 'rgba(0,0,0,0.2)'}
                            strokeWidth="12"
                            strokeLinejoin="round"
                        />
                    </svg>
                </button>
            )}
            {!!runKey && !isRunning && (
                <button type="button" className="bcr-replay" onClick={start} aria-label="Start animation" title="Nochmal abspielen">
                    <Icon icon="play" /> Nochmal
                </button>
            )}
            {(!isRunning && !canRun) && (
                <div style={{position:'absolute', top:'50%', left:'50%', transform:'translate(-50%,-50%)', color:'#777', fontSize:12}}>
                    No data to animate
                </div>
            )}
            <div id={props.id || 'running-points-chart'} ref={containerRef} className='bcr' style={{ width: '100%', position: 'relative' }}></div>
        </div>
    )
}

export default BarChartRace