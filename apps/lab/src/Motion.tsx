import { useState, useRef, useEffect, type RefObject } from 'react'
import {
  modulationAt,
  isEnvelope,
  shapes,
  type Lane,
  type Patch,
  type Settings,
  type Modulation,
} from '@flatumatrix/core'
import { Activity, X } from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './components/ui/select'
import { Button } from './components/ui/button'
import { Plate, Fader } from './components/flight'
import type { Frame } from './Membrane'

type Target = keyof Settings
const evolve: Modulation = {
  pressure: { shape: 'drift', depth: 0.32, period: 0.64 },
  tension: { shape: 'sine', depth: 0.19, period: 1.73 },
  seal: { shape: 'drift', depth: 0.2, period: 0.38 },
  irregularity: { shape: 'triangle', depth: 0.2, period: 2.47 },
}
const initial: Lane = { shape: 'drift', depth: 0.26, period: 0.58 }
function Trace({
  target,
  lane,
  seed,
  duration,
  live,
}: {
  target: Target
  lane: Lane
  duration: number
  seed: number
  live: RefObject<Frame | null> | null
}) {
  const cursor = useRef<SVGLineElement>(null)
  const [page, setPage] = useState(0)
  const note = isEnvelope(lane.shape)
  const span = note ? duration : lane.period * 3
  useEffect(() => {
    let id = 0
    function tick() {
      const t = note
        ? Math.min(0.99999, (live?.current?.envelopeTime ?? 0) / span)
        : (live?.current?.time ?? 0) / span
      setPage(Math.floor(t))
      cursor.current?.setAttribute('transform', 'translate(' + (t % 1) * 360 + ' 0)')
      if (live) id = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(id)
  }, [span, live, note])
  const points = Array.from({ length: 361 }, (_, i) =>
    [i, 50 - 48 * modulationAt(lane, (page + i / 360) * span, seed, target, duration)].join(','),
  ).join(' ')
  return (
    <div className="plot motion-trace">
      <svg
        viewBox="0 0 360 100"
        preserveAspectRatio="none"
        aria-label={note ? 'Modulation over one note' : 'Modulation offset over three periods'}
        role="img"
      >
        <path d="M0 50H360" stroke="var(--cream)" strokeDasharray="3 5" opacity=".6" />
        <polyline
          points={points}
          stroke="var(--mint)"
          fill="none"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        <line ref={cursor} x1="0" y1="0" x2="0" y2="100" stroke="var(--gold)" strokeWidth="2" />
      </svg>
    </div>
  )
}
export function Motion({
  params,
  labels,
  live,
  change,
  close,
}: {
  params: Patch
  labels: Record<Target, string>
  live: RefObject<Frame | null> | null
  change: (value: Modulation, gesture?: string) => void
  close: () => void
}) {
  const motion = params.modulation ?? {}
  const [draft, setDraft] = useState<Lane>(initial)
  const targets = Object.keys(labels) as Target[]
  const [target, setTarget] = useState<Target>(() => targets.find((k) => motion[k]) ?? 'pressure')
  const active = motion[target]
  const lane = active ?? draft
  const note = isEnvelope(lane.shape)
  function edit(delta: Partial<Lane>, gesture?: string) {
    const next = { ...motion, [target]: { ...lane, ...delta } }
    if (delta.depth === 0) {
      delete next[target]
      setDraft({ ...lane, depth: 0 })
    }
    change(next, gesture)
  }
  return (
    <Plate className="motion">
      <div className="routes">
        <h2>
          <Activity /> Modulation{' '}
          <small>
            {Object.keys(motion).length} / {targets.length}
          </small>
        </h2>
        <Select
          value={target}
          onValueChange={(v) => {
            setTarget(v as Target)
            setDraft(initial)
          }}
        >
          <SelectTrigger aria-label="Modulation target">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" className="max-h-72">
            {targets.map((k) => (
              <SelectItem key={k} value={k}>
                {labels[k]}
                {motion[k] && (
                  <span aria-hidden="true" className="route-dot">
                    ●
                  </span>
                )}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={lane.shape}
          onValueChange={(shape) =>
            edit({
              shape: shape as Lane['shape'],
              period:
                shape === 'pinch' || shape === 'fade'
                  ? Math.max(0.05, params.duration * 0.4)
                  : shape === 'bell'
                    ? params.duration
                    : lane.period,
            })
          }
        >
          <SelectTrigger aria-label="Modulation shape">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {shapes.map((k) => (
              <SelectItem key={k} value={k}>
                {k}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="mod-graph" data-active={!!active}>
        <div>
          {labels[target]}　/　{active ? 'Routed' : 'Preview'}
          <small>{(note ? params.duration : 3 * lane.period).toFixed(2)} s</small>
        </div>
        <Trace
          target={target}
          duration={params.duration}
          lane={lane}
          live={live}
          seed={params.seed}
        />
      </div>
      <div className="mod-dials">
        <Fader
          id="depth"
          label="Depth"
          min={-100}
          value={Math.round(lane.depth * 100)}
          text={Math.round(lane.depth * 100) + '%'}
          onChange={(v) => edit({ depth: v / 100 }, 'depth')}
        />
        <Fader
          id="period"
          label={note ? 'Span' : 'Period'}
          min={0}
          max={1000}
          value={Math.round((Math.log(lane.period / 0.05) / Math.log(1200)) * 1000)}
          text={lane.period.toFixed(2) + ' s'}
          onChange={(v) => edit({ period: Math.round(5 * 1200 ** (v / 1000)) / 100 }, 'period')}
        />
      </div>
      <div className="mod-actions">
        <Button
          aria-pressed={!!active}
          onClick={() =>
            edit(active ? { depth: 0 } : { ...lane, depth: lane.depth || initial.depth })
          }
        >
          {active ? 'Remove' : 'Assign'}
        </Button>
        <Button
          title="Add evolving pressure, tension, seal and irregularity"
          onClick={() => {
            change({ ...motion, ...evolve })
            setTarget('pressure')
          }}
        >
          Evolve
        </Button>
        <Button disabled={!Object.keys(motion).length} onClick={() => change({})}>
          Clear all
        </Button>
        <Button onClick={close}>
          <X /> Done
        </Button>
      </div>
    </Plate>
  )
}
