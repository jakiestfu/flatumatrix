import { useEffect, useState, useRef } from 'react'
import { RotateCcw } from 'lucide-react'
import { play } from '@flatumatrix/web'
import { Button } from './components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from './components/ui/dialog'
import { InstrumentId, TerminalWordmark } from './components/flight'
import core from '../../../packages/core/package.json' with { type: 'json' }
import { labPreset } from './links'
import { modes } from './bank'

// The archive and the power-on run use the same recipe. Never mutate the
// active patch or route startup into the user's recording or moisture tank.
const preset = 'ignition'
const sound = labPreset(preset)
const seen = 'flatumatrix.poot.v1'
const tests = [
  'Load Flatumatrix',
  'Calibrate Sphinctron',
  'Prime liquid film',
  'Align Sprectum analyzer',
  'Test “valve” response',
  'Clear for emission',
]
function firstVisit() {
  try {
    return localStorage.getItem(seen) !== '1'
  } catch {
    return true
  }
}

export function Boot({ stop, analyser }: { stop: () => void; analyser: AnalyserNode | null }) {
  const [open, setOpen] = useState(firstVisit)
  const [stage, setStage] = useState(0)
  const [status, setStatus] = useState<'starting' | 'blocked' | 'playing' | 'done' | 'error'>(
    'starting',
  )
  const active = useRef<AbortController | null>(null)
  const readout = useRef<HTMLSpanElement>(null)
  const poot = stage >= 4

  function close() {
    active.current?.abort()
    setOpen(false)
    try {
      localStorage.setItem(seen, '1')
    } catch {
      /* Private browsing */
    }
  }

  function start() {
    active.current?.abort()
    const run = new AbortController()
    active.current = run
    setStatus('starting')
    setStage(0)
    setOpen(true)
    // Some browsers suspend Web Audio until a gesture. Let the visual
    // checks start anyway, and offer an explicit restart with sound.
    const begin = performance.now()
    let live = false
    const advance = (elapsed: number) => {
      setStage(Math.min(tests.length, Math.floor((elapsed * tests.length) / sound.duration)))
    }
    const silent = window.setInterval(() => {
      if (performance.now() - begin > 400) setStatus('blocked')
      const ratio = Math.min(1, (performance.now() - begin) / (sound.duration * 1000))
      advance(ratio * sound.duration)
      if (ratio === 1) window.clearInterval(silent)
    }, 50)
    const clear = () => window.clearInterval(silent)
    run.signal.addEventListener('abort', clear, { once: true })
    void play(sound, {
      signal: run.signal,
      onframe: (frame) => {
        if (run.signal.aborted) return
        if (!live) {
          live = true
          clear()
          setStatus('playing')
        }
        const ratio = Math.min(1, frame.time / sound.duration)
        advance(frame.time)
        if (readout.current)
          readout.current.textContent =
            ratio === 1
              ? 'Ready'
              : String(Math.round(frame.frequencyHz)).padStart(3) +
                ' Hz / ' +
                String(Math.round(100 * frame.volume)).padStart(3) +
                '%'
      },
    })
      .then(() => {
        if (run.signal.aborted) return
        setStage(tests.length)
        setStatus('done')
      })
      .catch(() => {
        if (run.signal.aborted) return
        clear()
        setStatus('error')
      })
  }
  useEffect(() => {
    if (firstVisit()) start()
    return () => active.current?.abort()
  }, [])
  return (
    <>
      <InstrumentId
        analyser={analyser}
        version={core.version}
        boot={() => {
          stop()
          start()
        }}
      />
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!v) close()
        }}
      >
        <DialogContent
          className="startup"
          showCloseButton={false}
          onPointerDownOutside={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.key.toLowerCase() === 'b' && !e.repeat && !e.metaKey && !e.ctrlKey) start()
          }}
        >
          <div className="boot-top">
            <span>IAF / 01</span>
            <span>起動試験</span>
            <span>REV {core.version}</span>
          </div>
          <DialogTitle>
            <TerminalWordmark />
          </DialogTitle>
          <DialogDescription className="sequence-label">
            <strong key={String(poot)} data-poot={poot}>
              {poot ? 'Poot sequence' : 'Boot sequence'}
            </strong>
            <span>
              {modes[preset]} / {sound.duration.toFixed(2)} s
            </span>
          </DialogDescription>
          <div className="boot-lines">
            {tests.map((label, i) => (
              <div key={label} data-phase={stage > i ? 'ok' : stage === i ? 'scan' : 'wait'}>
                <span>0{i + 1}</span>
                {label}
                <i />
                <b>{stage > i ? 'PASS' : stage === i ? 'SCAN' : '––'}</b>
              </div>
            ))}
          </div>
          <div className="boot-actions">
            {status === 'playing' || status === 'starting' ? (
              <span ref={readout}>{status === 'playing' ? 'Ignition' : 'Starting…'}</span>
            ) : (
              <Button variant={status === 'done' ? 'ghost' : 'outline'} onClick={start}>
                {status === 'done' && <RotateCcw />}
                {status === 'done'
                  ? 'Replay · B'
                  : status === 'error'
                    ? 'Retry audio'
                    : 'Enable sound'}
              </Button>
            )}
            <Button className="enter-console" onClick={close}>
              Enter console
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
