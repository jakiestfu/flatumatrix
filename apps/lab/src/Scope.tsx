import { memo, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Box, Expand, ZoomOut, Timer, SquareCheck, Square } from 'lucide-react'
import type { Settings } from '@flatumatrix/core'
import { Plate } from './components/flight'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Toggle } from '@/components/ui/toggle'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from '@/components/ui/dialog'
import { Membrane, type Frame } from './Membrane'

type Preview = {
  points: { t: number; wave: number[]; pressure: number }[]
  frames: Frame[]
  samples: Float32Array<ArrayBuffer>
  peak: number
  rms: number
  duration: number
  cursor: number
}
const db = (x: number) => (x === 0 ? '−∞' : (20 * Math.log10(x)).toFixed(1))
const Wave = memo(({ preview: p }: { preview: Preview }) => {
  const y = (a: number) => 50 - (a * 47) / Math.max(p.peak, 0.001)
  const line = p.points
    .map(({ wave }, i) => 'M' + i + ' ' + y(wave[1]).toFixed(2) + 'V' + y(wave[0]).toFixed(2))
    .join('')
  return (
    <svg
      viewBox="0 0 1000 100"
      preserveAspectRatio="none"
      role="img"
      aria-label="Peak-normalized waveform and driving pressure"
    >
      <title>Amplitude in mint · Pressure in orange</title>
      <path d={line} stroke="var(--mint)" strokeWidth="1.55" />
      <polyline
        points={p.points
          .filter((_, i) => i % 4 === 0)
          .map(({ pressure }, i) => [i * 4, 50 - pressure * 45].join(','))
          .join(' ')}
        stroke="#ff9957"
        strokeWidth="1.2"
        vectorEffect="non-scaling-stroke"
        strokeDasharray="4 4"
        fill="none"
      />
    </svg>
  )
})

// Evaluate only the log-spaced display bins, using a Hann-windowed Goertzel
// recurrence for both live analyser data and the offline waveform cursor.
const windowSize = 2048
const taper = Float32Array.from(
  { length: windowSize },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (windowSize - 1)),
)
const bands = Array.from(
  { length: 96 },
  (_, i) => 2 * Math.cos((2 * Math.PI * 32 * 512 ** (i / 95)) / 48000),
)
function Spectrum({
  preview,
  ratio,
  analyser,
  time,
}: {
  preview: Preview
  ratio: number
  analyser: AnalyserNode | null
  time: number
}) {
  const graph = useRef<SVGSVGElement>(null)
  const [input] = useState(() => new Float32Array(windowSize))
  useEffect(() => {
    if (analyser) analyser.getFloatTimeDomainData(input)
    else {
      const offset = Math.round(ratio * preview.samples.length) - windowSize / 2
      for (let i = 0; i < windowSize; i++) input[i] = preview.samples[offset + i] ?? 0
    }
    for (let i = 0; i < windowSize; i++) input[i] *= taper[i]
    const levels = bands.map((c) => {
      let a = 0,
        b = 0
      for (let i = 0; i < windowSize; i++) {
        const q = input[i] + c * a - b
        b = a
        a = q
      }
      return 10 * Math.log10(Math.max(1e-12, (a * a + b * b - c * a * b) / (windowSize / 4) ** 2))
    })
    const top = Math.max(-48, ...levels)
    graph.current!.setAttribute('data-reference', top.toFixed(1))
    levels.forEach((v, i) => {
      const h = 1 + 96 * Math.max(0, 1 + (v - top) / 72)
      graph.current!.children[i].setAttribute('y', String(100 - h))
    })
  }, [preview, ratio, analyser, time, input])
  return (
    <svg
      ref={graph}
      role="img"
      aria-label="Log frequency spectrum, 72 dB relative range"
      viewBox="0 0 960 100"
      preserveAspectRatio="none"
    >
      {bands.map((_, i) => (
        <rect
          key={i}
          style={{ animationDelay: -0.055 * i - 0.42 * Math.sin(i * 0.46) + 's' }}
          x={i * 10 + 1}
          width={6.4}
          height={100}
          fill="var(--orange)"
        />
      ))}
    </svg>
  )
}
const metrics = [
  ['pressure', 'Pressure'],
  ['opening', 'Aperture'],
  ['flow', '“Valve” flow'],
  ['leakage', 'Leak flow'],
  ['contact', 'Impact'],
  ['film', 'Film load'],
  ['pocket', 'Pocket fill'],
  ['vent', 'Venting'],
  ['obstruction', 'Flow blocked'],
  ['adhesion', 'Adhesion'],
  ['resonanceHz', 'Cavity Hz'],
  ['frequencyHz', 'Drive Hz'],
  ['reservoir', 'Reservoir'],
  ['displacement', 'Position'],
  ['velocity', 'Velocity'],
  ['turbulence', 'Air noise'],
  ['resonance', 'Resonance'],
  ['liquid', 'Liquid'],
  ['reverb', 'Reverb'],
  ['compression', 'Compression'],
  ['recoil', 'Recoil'],
] as const

export function Scope({
  fire,
  slow,
  onSlowChange,
  params,
  started,
  live,
  analyser,
}: {
  fire: ReactNode
  slow: boolean
  onSlowChange: (enabled: boolean) => void
  params: Settings
  started: number
  analyser: RefObject<AnalyserNode | null>
  live: RefObject<Frame | null>
}) {
  const [preview, setPreview] = useState<Preview>()
  const [fraction, setFraction] = useState<number | null>(null)
  const [playing, setPlaying] = useState<Frame | null>(null)
  const [macro, setMacro] = useState(false)
  const [perspective, setPerspective] = useState(true)
  const [auto, setAuto] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [detail, setDetail] = useState(false)
  useEffect(() => {
    if (!macro || detail) return
    function wide(e: KeyboardEvent) {
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !document.querySelector('[role="dialog"],[role="alertdialog"],[role="listbox"]')
      ) {
        setMacro(false)
      }
    }
    window.addEventListener('keydown', wide)
    return () => window.removeEventListener('keydown', wide)
  }, [macro, detail])
  const worker = useRef<Worker | null>(null)
  const pending = useRef<Settings | null>(null)
  const busy = useRef(false)
  useEffect(() => {
    const w = new Worker(new URL('./preview.ts', import.meta.url), { type: 'module' })
    worker.current = w
    w.onmessage = ({ data }) => {
      setPreview(data)
      setFraction(null)
      if (pending.current) {
        w.postMessage(pending.current)
        pending.current = null
      } else busy.current = false
    }
    return () => w.terminate()
  }, [])
  useEffect(() => {
    if (busy.current) pending.current = params
    else {
      busy.current = true
      worker.current?.postMessage(params)
    }
  }, [params])
  useEffect(() => {
    if (!started) {
      setPlaying(null)
      return
    }
    setFraction(null)
    // Numbers and the spectrum need fewer repaints than the independent flow display.
    let request = 0,
      last = -100
    function tick(now = 0) {
      if (now - last > 40) {
        setPlaying(live.current)
        last = now
      }
      request = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(request)
  }, [started, live])
  if (!preview) return <div className="monitors loading" aria-busy="true" />
  const index = Math.round((preview.frames.length - 1) * (fraction ?? preview.cursor))
  const inspect = fraction !== null
  const frame = started
    ? (playing ?? preview.frames[0])
    : inspect
      ? preview.frames[index]
      : preview.frames[0]
  const ratio = Math.min(1, (started ? frame.envelopeTime : frame.time) / preview.duration)
  const motion = (
    <Toggle
      size="sm"
      aria-label="Slow motion"
      aria-keyshortcuts="L"
      pressed={slow}
      title="Half-speed sound and motion (L) · Fire to play"
      onPressedChange={onSlowChange}
      onClick={(e) => {
        // A pointer click should leave Space available to the transport.
        if (e.detail) e.currentTarget.blur()
      }}
    >
      <Timer />
      <b>
        S<u>l</u>ow motion
      </b>
      <span>½×</span>
    </Toggle>
  )
  const display = (
    <div className="simulation grid-paper" data-macro={macro}>
      <Membrane
        macro={macro}
        onZoom={() => setMacro(!macro)}
        charge={params.pressure}
        viscosity={started || inspect ? frame.viscosity : params.viscosity}
        live={started ? live : null}
        perspective={macro || perspective}
        auto={auto}
        paused={!started && inspect}
        rate={started && slow ? 0.5 : 1}
        onManual={() => setAuto(false)}
        f={frame}
        active={!!started || inspect}
      />
      <span className="timestamp">
        {started ? (slow ? 'SLOW' : 'LIVE') : inspect ? 'INSPECT' : 'SEALED'} &nbsp;{' '}
        <span>{(frame.time * 1000).toFixed(1)}</span> ms
      </span>
    </div>
  )
  const scrub = (
    <Slider
      className="scrub"
      aria-label="Inspect time"
      aria-valuetext={frame.time.toFixed(4) + ' seconds'}
      disabled={!!started}
      value={[Math.round(ratio * (preview.frames.length - 1))]}
      max={preview.frames.length - 1}
      onValueChange={([v]) => {
        setFraction(v === 0 ? null : v / (preview.frames.length - 1))
      }}
    />
  )
  return (
    <div className="monitors">
      <Plate className="chamber">
        <div className="screen-title">
          {macro ? (
            <Button
              variant="ghost"
              aria-label="Return to wide view"
              title="Return to wide view (Z)"
              onClick={() => setMacro(false)}
            >
              <ZoomOut /> Wide
            </Button>
          ) : (
            <Toggle
              size="sm"
              aria-label="3D projection"
              title="Toggle 3D projection"
              pressed={perspective}
              onPressedChange={setPerspective}
            >
              <Box />
              3D
            </Toggle>
          )}
          <Toggle
            size="sm"
            className="auto-orbit"
            aria-label="Auto-rotate"
            aria-keyshortcuts="A"
            title="Auto-rotate"
            disabled={!macro && !perspective}
            pressed={auto && (macro || perspective)}
            onPressedChange={setAuto}
          >
            {auto && (macro || perspective) ? <SquareCheck /> : <Square />}{' '}
            <b>
              <u>A</u>uto
            </b>
          </Toggle>
          {motion}
          <Dialog open={detail} onOpenChange={setDetail}>
            <DialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="All signals"
                title="Expand and inspect all signals"
              >
                <Expand />
              </Button>
            </DialogTrigger>
            <DialogContent
              className="inspector sm:max-w-4xl"
              onKeyDown={(event) => {
                if (
                  event.key.toLowerCase() === 'z' &&
                  !event.metaKey &&
                  !event.ctrlKey &&
                  !event.altKey &&
                  !event.repeat
                )
                  setMacro((v) => !v)
              }}
            >
              <DialogTitle>Sphinctron “Valve” dynamics</DialogTitle>
              <DialogDescription>All signals · Relative units unless labeled</DialogDescription>
              {display}
              <div className="timeline">{scrub}</div>
              <div className="inspect-playback">
                {fire}
                {motion}
                <span>Hold F to sustain · S to stop</span>
              </div>
              <dl>
                {metrics.map(([key, label]) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>{frame[key].toFixed(key.endsWith('Hz') ? 0 : 3)}</dd>
                  </div>
                ))}
              </dl>
            </DialogContent>
          </Dialog>
        </div>
        {detail ? <div className="simulation grid-paper" /> : display}
      </Plate>
      <Plate className="output">
        <h2>
          <span className="signal-type" data-echo="Acoustic telemetry">
            Acoustic telemetry
          </span>
          <i className="stripes" />
        </h2>
        <section data-idle={!started && !inspect && !detail}>
          <div className="screen-title">
            <h3>
              Waveform <small>（時間波形）</small>
            </h3>
            <span>{(preview.duration * 125).toFixed(1)} ms/div</span>
          </div>
          <div className="plot grid-paper wave">
            <Wave preview={preview} />
            {scrub}
          </div>
          <div className="ticks">
            {[0, 1, 2, 3, 4].map((i) => (
              <span key={i}>{((preview.duration * i) / 4).toFixed(2)}s</span>
            ))}
          </div>
        </section>
        <section data-idle={!started && !inspect && !detail}>
          <div className="screen-title">
            <h3>
              Sprectum <small>（周波数）</small>
            </h3>
            <span>72 dB span</span>
          </div>
          <div className="plot grid-paper">
            <Spectrum
              time={frame.time}
              preview={preview}
              ratio={started || inspect ? ratio : preview.cursor}
              analyser={started ? analyser.current : null}
            />
          </div>
          <div className="ticks">
            {['32 Hz', '128', '512', '2k', '8k', '16k'].map((s, i) => (
              <span key={s} style={{ left: Math.min((i * 2) / 9, 1) * 100 + '%' }}>
                {s}
              </span>
            ))}
          </div>
        </section>
        <dl className="levels">
          <div>
            <dt>RMS</dt>
            <dd>{db(preview.rms)} dBFS</dd>
          </div>
          <div>
            <dt>Peak</dt>
            <dd>{db(preview.peak)} dBFS</dd>
          </div>
          <div>
            <dt>Air time</dt>
            <dd>{preview.duration.toFixed(3)} s</dd>
          </div>
        </dl>
      </Plate>
    </div>
  )
}
