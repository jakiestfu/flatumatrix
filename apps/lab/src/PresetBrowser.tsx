import { useState, useRef, memo, type KeyboardEvent } from 'react'
import { LayoutGrid, Search, Star } from 'lucide-react'
import { presets, type Preset } from '@flatumatrix/core'
import { Button } from './components/ui/button'
import { Input } from './components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogTrigger,
  DialogTitle,
  DialogDescription,
} from './components/ui/dialog'
import { families, modes, order, topPresets } from './bank'

const featured = 'Top presets'
const groups = Object.keys(families) as (keyof typeof families)[]
const familyOf = (key: Preset) =>
  groups.find((g) => (families[g] as readonly Preset[]).includes(key))!
const numberOf = (key: Preset, bank: readonly Preset[] = order) =>
  String(bank.indexOf(key) + 1).padStart(2, '0')
const colors = {
  Airflow: 'var(--line)',
  Tonal: 'var(--gold)',
  Contact: 'var(--red)',
  Liquid: 'var(--mint)',
  'Tongue flutter': 'var(--cream)',
}

// Closed polar traces, analogous to an XY scope. Each ring samples the same
// parameter field at a different depth. No randomness or audio render needed.
const Signature = memo(function Signature({ id, large = false }: { id: Preset; large?: boolean }) {
  const s = presets[id]
  const lobes = 2 + Math.round(s.tension * 8)
  const rings = large ? 19 : 7
  const paths = Array.from({ length: rings }, (_, j) => {
    const d = j / (rings - 1)
    const points = []
    for (let i = 0; i < (large ? 320 : 132); i++) {
      const t = (i * Math.PI * 2) / (large ? 320 : 132)
      const wave = Math.sin(t * lobes + d * s.swell * 3 + s.seal * 5)
      const kink = Math.cos(t * (s.pulses * 2 + 1) + s.duration * 4 + d * 3)
      const radius =
        26 +
        9 * s.pressure -
        (9 + 10 * s.seal) * d +
        (2 + 7 * s.contact) * wave +
        (2 + 4 * s.wetness) * kink +
        3 * s.irregularity * Math.cos(23 * t + s.viscosity * d * 5)
      const a = t + s.tension + d * (0.08 + s.wetness * 0.9 + s.irregularity * 0.38)
      points.push(
        (radius * Math.cos(a)).toFixed(1) +
          ',' +
          (radius * Math.sin(a) * (1 - 0.27 * s.damping)).toFixed(1),
      )
    }
    return (
      <polygon
        key={j}
        points={points.join(' ')}
        strokeWidth={large ? 0.57 : 1.45}
        opacity={1 - d * 0.65}
      />
    )
  })
  return (
    <svg
      aria-hidden
      viewBox="-51 -51 102 102"
      fill="none"
      stroke={colors[familyOf(id)]}
      className="signature"
    >
      {large && (
        <g strokeWidth=".4" opacity=".65">
          <circle r="48" strokeDasharray=".4 1.61" strokeWidth="2.2" />
          <circle r="42" />
          <path d="M-51 0H51M0 -51V51" strokeDasharray="1 2" />
        </g>
      )}
      {paths}
      <circle r={1 + s.pulses * 0.48} fill="currentColor" stroke="none" />
    </svg>
  )
})

export function PresetBrowser({
  preset,
  topOnly,
  onSelect,
  restoreFocus,
}: {
  preset: Preset
  topOnly: boolean
  onSelect: (name: Preset, ranked: boolean) => void
  restoreFocus: () => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState(topOnly ? featured : 'All')
  const [hover, setHover] = useState(preset)
  const list = useRef<HTMLDivElement>(null)
  const ranked = group === featured
  const options = (ranked ? topPresets : order).filter(
    (k) =>
      (ranked || group === 'All' || familyOf(k) === group) &&
      (modes[k] + ' ' + familyOf(k)).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const focus = options.includes(hover) ? hover : options[0]
  const p = focus && presets[focus]
  function navigate(e: KeyboardEvent) {
    if (!list.current || !options.length) return
    const items = Array.from(list.current.querySelectorAll('button'))
    const n = getComputedStyle(list.current).gridTemplateColumns.split(' ').length
    const offsets: Record<string, number> = {
      ArrowUp: -n,
      ArrowDown: n,
      ArrowLeft: -1,
      ArrowRight: 1,
    }
    const offset = offsets[e.key]
    if (!offset) return
    const i = items.indexOf(e.target as HTMLButtonElement)
    if (i === -1 && e.key !== 'ArrowDown') return
    e.preventDefault()
    items[i === -1 ? 0 : Math.min(items.length - 1, Math.max(0, i + offset))].focus()
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v)
        if (v) {
          setHover(preset)
          setQuery('')
          setGroup(topOnly ? featured : 'All')
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          className="preset-trigger"
          title="Browse presets (P)"
          aria-label={'Browse presets · ' + modes[preset]}
          aria-keyshortcuts="P"
        >
          <span className="bank-index">{numberOf(preset, topOnly ? topPresets : order)}</span>
          <strong>{modes[preset]}</strong>
          <LayoutGrid />
        </Button>
      </DialogTrigger>
      <DialogContent
        className="catalog"
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          restoreFocus()
        }}
        onKeyDown={navigate}
      >
        <div className="catalog-top">
          <DialogTitle>
            Preset archive <small>音響標本</small>
          </DialogTitle>
          <DialogDescription>
            IAF / {options.length} of {order.length} emissions
          </DialogDescription>
          <label>
            <Search />
            <Input
              aria-label="Search presets"
              placeholder="Search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                if (ranked && e.target.value.trim()) setGroup('All')
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && options.length === 1) {
                  e.preventDefault()
                  list.current?.querySelector('button')?.click()
                }
              }}
            />
          </label>
        </div>
        <div className="catalog-groups">
          {[featured, 'All', ...groups].map((g) => (
            <Button
              key={g}
              variant="outline"
              className={g === featured ? 'top-filter' : undefined}
              aria-pressed={group === g}
              onClick={() => {
                setGroup(g)
                if (list.current) list.current.scrollTop = 0
              }}
            >
              {g === featured && <Star aria-hidden fill="currentColor" />}
              {g}
            </Button>
          ))}
        </div>
        <div className="catalog-body">
          {p && (
            <div className="specimen">
              <div>
                <span>FL–{numberOf(focus)}</span> / {familyOf(focus)}
              </div>
              <Signature id={focus} large />
              <h3>{modes[focus]}</h3>
              <dl>
                {(['pressure', 'seal', 'tension', 'wetness'] as const).map((k) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{Math.round(p[k] * 100)}%</dd>
                  </div>
                ))}
              </dl>
              <div>
                {p.duration.toFixed(2)}s　/　{p.pulses} {p.pulses === 1 ? 'pulse' : 'pulses'}
              </div>
            </div>
          )}
          <div
            className="catalog-grid"
            ref={list}
            data-ranked={ranked}
            style={
              ranked && options.length
                ? {
                    gridTemplateRows:
                      'repeat(' + options.length + ', minmax(var(--pick-height), 1fr))',
                  }
                : undefined
            }
            role="group"
            aria-label={group}
          >
            {options.map((key) => (
              <Button
                key={key}
                aria-pressed={preset === key}
                variant="ghost"
                onPointerEnter={() => setHover(key)}
                onFocus={() => setHover(key)}
                onClick={() => {
                  onSelect(key, ranked)
                  setOpen(false)
                }}
              >
                {ranked ? (
                  <b aria-hidden className="pick-rank">
                    {numberOf(key, topPresets)}
                  </b>
                ) : (
                  <small aria-hidden>
                    {numberOf(key)}
                    {topPresets.includes(key) && <Star fill="currentColor" />}
                  </small>
                )}
                <Signature id={key} />
                <span>{modes[key]}</span>
                {ranked && (
                  <>
                    <span aria-hidden className="pick-family">
                      {familyOf(key)}
                    </span>
                    <span aria-hidden className="pick-spec">
                      FL–{numberOf(key)}　/　{presets[key].duration.toFixed(2)} s
                    </span>
                  </>
                )}
              </Button>
            ))}
            {!options.length && <p>No matching emissions.</p>}
          </div>
        </div>
        <div className="catalog-foot">
          ↓ ↑ ← → Move　/　Enter Select　/　Esc Close <span>Room settings retained</span>
        </div>
      </DialogContent>
    </Dialog>
  )
}
