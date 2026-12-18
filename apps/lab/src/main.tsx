import { EvaShell, setSfxEnabled } from '@flatumatrix/eva-ui'
import { Moisture, type Reservoir } from './components/moisture'
import { Meltdown } from './components/meltdown'
import { AutoTension, meltdownPatch } from './reservoir'
import { useState, useRef, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity,
  AudioLines,
  ChevronLeft,
  ChevronRight,
  Play,
  Square,
  Shuffle,
  Download,
  Copy,
  Check,
  Link2,
  RotateCcw,
  Repeat2,
} from 'lucide-react'
import {
  render,
  encodeWav,
  spaces,
  decaySeconds,
  type Space,
  type Patch,
  type Settings,
  type Voice,
  type Preset,
} from '@flatumatrix/core'
import { createInstrument, type Instrument, type PlaybackRate } from '@flatumatrix/web'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Boot } from './Boot'
import { Plate, Bank, Fader, SideRails } from './components/flight'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Toggle } from '@/components/ui/toggle'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
  SelectItem,
} from '@/components/ui/select'
import { Kbd } from '@/components/ui/kbd'
import { Guide, Research, GitHubStar } from './Guide'
import { useExamples } from './Install'
import { modes, order, topPresets } from './bank'
import { PresetBrowser } from './PresetBrowser'
import { Motion } from './Motion'
import { Scope } from './Scope'
import { decode, encode, labPreset, portaPottyMix, urlEditor } from './links'
import './style.css'

const groups = [
  ['Source', ['pressure', 'swell', 'tension', 'duration']],
  ['“Valve”', ['seal', 'damping', 'contact', 'oral']],
  ['Texture', ['irregularity', 'wetness', 'viscosity', 'muffling']],
  ['Reverb', ['reverb', 'reverbDecay', 'reverbTone']],
] as const
const labels = {
  pulses: 'Pulses',
  seed: 'Seed',
  space: 'Room',
  pressure: 'Pressure',
  volume: 'Volume',
  swell: 'Pressure swell',
  tension: 'Tension',
  duration: 'Duration',
  seal: 'Seal',
  damping: 'Damping',
  contact: 'Contact hardness',
  oral: 'Oral resonance',
  irregularity: 'Irregularity',
  wetness: 'Wetness',
  viscosity: 'Viscosity',
  reverb: 'Mix',
  reverbDecay: 'Decay',
  reverbTone: 'Brightness',
  muffling: 'Muffling',
}
function App() {
  const reservoir = useRef<Reservoir>(null)
  const [phase, setPhase] = useState(0)
  const emergency = useRef(false)
  const emergencyEnd = useRef(0)
  const [editMotion, setEditMotion] = useState(false)
  const [bank, setBank] = useState('Source')
  const [initial] = useState(() => decode(location.search))
  const [ramp] = useState(() => Object.assign(new AutoTension(), { enabled: initial.autoTension }))
  const [auto, setAuto] = useState(initial.autoTension)
  const [tensionPercent, showTension] = useState<number | null>(null)
  const [urls] = useState(urlEditor)
  const explicit = useRef(initial.explicit)
  const [params, setParams] = useState(initial.config)
  const [linked, setLinked] = useState(false)
  const [preset, setPreset] = useState<Preset>(initial.preset)
  const [topOnly, setTopOnly] = useState(() => topPresets.includes(initial.preset))
  const [seedText, setSeedText] = useState(String(params.seed))
  const recording = useRef<Float32Array[]>([])
  const [take, setTake] = useState<Float32Array[]>([])
  const overflow = useRef(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const live = useRef<ReturnType<Voice['inspect']> | null>(null)
  const [started, setStarted] = useState(0)
  // The gate can close while the voice is still rendering a release or room tail.
  const [firing, setFiring] = useState(false)
  const [slow, setSlow] = useState(false)
  const playbackRate = useRef<PlaybackRate>(1)
  function changeSpeed(enabled: boolean) {
    playbackRate.current = enabled ? 0.5 : 1
    engine.current?.setPlaybackRate(playbackRate.current)
    setSlow(enabled)
  }
  const [loop, setLoop] = useState(false)
  const looping = useRef(false)
  const latest = useRef(params)
  const audio = useRef<AudioContext | null>(null)
  const analyser = useRef<AnalyserNode | null>(null)
  const engine = useRef<Instrument | null>(null)
  const transport = useRef<HTMLButtonElement>(null)
  const selected = useRef(false)
  function restoreFocus(event: Event) {
    if (!selected.current) return
    selected.current = false
    event.preventDefault()
    transport.current?.focus({ preventScroll: true })
  }
  const pending = useRef<Promise<Instrument> | null>(null)
  const request = useRef(0)
  const press = useRef<{ at: number; input: string | number } | null>(null)
  const examples = useExamples(preset, params)
  const modified = encode(preset, params) !== '?preset=' + preset
  useEffect(
    () => () => {
      request.current++
      engine.current?.dispose()
      void audio.current?.close()
    },
    [],
  )
  function resetTension(base = latest.current.tension) {
    ramp.reset(base)
    showTension(null)
    if (!emergency.current)
      engine.current?.set({ tension: base, modulation: latest.current.modulation ?? {} })
  }
  function finishTension() {
    const base = latest.current.tension
    const value = ramp.end(base)
    showTension(value === base ? null : Math.round(value * 100))
  }
  function trigger() {
    // Loop is a latched hold. Read both inputs when the worklet is ready,
    // including when an initial tap ended before AudioContext.resume().
    const held = looping.current || press.current !== null
    setFiring(held)
    recording.current = []
    overflow.current = false
    live.current = null
    reservoir.current?.start()
    const source = latest.current
    const tension = ramp.start(source.tension, held)
    showTension(tension === source.tension ? null : Math.round(tension * 100))
    const patch = { ...source, ...ramp.controls(source, tension) }
    if (held) engine.current!.hold(patch)
    else engine.current!.play(patch)
    setStarted(performance.now())
  }
  function stop() {
    request.current++
    press.current = null
    setFiring(false)
    finishTension()
    engine.current?.stop()
    if (emergency.current) {
      emergency.current = false
      reservoir.current?.drain()
    }
    setLoading(false)
    setStarted(0)
  }
  function onPhase(next: number) {
    setPhase(next)
    ramp.critical = next >= 2
    if (next === 0) resetTension()
  }
  function beginMeltdown() {
    const frame = live.current
    if (!frame || !engine.current || document.hidden) {
      reservoir.current?.drain()
      return
    }
    // Latch before the next keyup or completion callback. The new worklet
    // voice takes over even if a short pulse was just about to finish.
    emergency.current = true
    setFiring(true)
    press.current = null
    recording.current = []
    finishTension()
    const patch = meltdownPatch(
      { ...latest.current, tension: ramp.enabled ? 1 : frame.tension, volume: frame.volume },
      frame.reverbMix,
      frame.wetness,
    )
    emergencyEnd.current = patch.duration
    engine.current.play(patch)
    setStarted(performance.now())
  }
  // Track the initiating key or pointer so another release cannot close the gate.
  function beginPress(input: string | number) {
    if (press.current || emergency.current) return
    press.current = { at: performance.now(), input }
    setFiring(true)
    void start()
  }
  function releasePress() {
    if (!press.current) return
    const tap = performance.now() - press.current.at < 150
    press.current = null
    if (looping.current) return
    setFiring(false)
    if (tap) ramp.tap()
    else finishTension()
    if (!tap && loading) stop()
    else engine.current?.release(tap)
  }
  function changeLoop(enabled: boolean) {
    looping.current = enabled
    setLoop(enabled)
    // Let Space fire immediately after a click on the toggle.
    transport.current?.focus({ preventScroll: true })
    if (press.current || emergency.current) return
    setFiring(enabled && (loading || !!started))
    if (!enabled && loading) return stop()
    if (!started) return
    if (enabled) {
      // A one-shot has already closed its gate. Begin one held take.
      trigger()
    } else {
      finishTension()
      engine.current?.release()
    }
  }
  async function start() {
    const id = ++request.current
    setLoading(true)
    setError('')
    try {
      const ctx = (audio.current ??= new AudioContext({ sampleRate: 48000 }))
      await ctx.resume()
      setSfxEnabled(true, ctx)
      if (id !== request.current) return
      if (!engine.current) {
        const instrument = await (pending.current ??= createInstrument(ctx))
        if (id !== request.current) return
        instrument.node.connect(ctx.destination)
        analyser.current = ctx.createAnalyser()
        analyser.current.fftSize = 2048
        instrument.node.connect(analyser.current)
        instrument.node.onprocessorerror = () => {
          setError('Audio processing failed. Reload to restart the audio engine.')
          stop()
        }
        instrument.onframe = (frame) => {
          // A membrane oscillating above the display rate may be closed on
          // every sampled instant. Preserve the flux between those instants.
          live.current =
            frame.pressure > 0
              ? { ...frame, opening: frame.meanOpening, flow: frame.meanFlow }
              : frame
          if (emergency.current) {
            // Fade has already silenced both the source and the room. Skip
            // processing the remaining silent Flathedral tail and any repeat.
            if (frame.time >= emergencyEnd.current) {
              instrument.stop()
              setFiring(false)
              setStarted(0)
            }
            return
          }
          const active = frame.pressure > 0
          const fill = reservoir.current?.sample(frame.time, active ? frame.wetness : 0) ?? 0
          const tension = ramp.sample(frame.time, latest.current.tension, active, fill)
          if (fill >= 100) return beginMeltdown()
          if (tension !== undefined) {
            instrument.set(ramp.controls(latest.current, tension))
            showTension(Math.round(tension * 100))
          }
        }
        instrument.onchunk = (part) => {
          if (overflow.current || emergency.current) return
          if (recording.current.length * 4096 >= ctx.sampleRate * 180) {
            overflow.current = true
            recording.current = []
            setError('Live capture exceeded three minutes. Preset export is still available.')
          } else recording.current.push(part)
        }
        instrument.onended = () => {
          setFiring(false)
          if (emergency.current) return setStarted(0)
          finishTension()
          if (recording.current.length) setTake(recording.current)
          setStarted(0)
        }
        if (playbackRate.current !== 1) instrument.setPlaybackRate(playbackRate.current)
        engine.current = instrument
      }
      trigger()
    } catch (e) {
      if (id !== request.current) return
      pending.current = null
      press.current = null
      setFiring(false)
      setError(e instanceof Error ? e.message : 'Unable to start audio.')
    } finally {
      if (id === request.current) setLoading(false)
    }
  }
  useEffect(() => {
    function down(e: KeyboardEvent) {
      const target = e.target
      if (emergency.current) {
        // A sustained Space can start auto-repeating on the newly focused
        // shutdown button. Only a fresh press should activate that button.
        if ((e.code === 'Space' || e.code === 'Enter') && e.repeat) e.preventDefault()
        return
      }
      if (
        e.defaultPrevented ||
        (e.target instanceof Element &&
          e.target.closest('[data-slot="toggle-group"]') &&
          !/^[a-z]$/i.test(e.key)) ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey ||
        !(target instanceof HTMLElement) ||
        target.isContentEditable ||
        target.closest(
          'input,textarea,select,[role="dialog"]:not(.inspector),[role="listbox"],[role="option"],[aria-expanded="true"]',
        )
      )
        return
      if (e.isComposing) return
      if (
        target.closest('.inspector') &&
        !['f', 's', 'l', ' ', 'enter'].includes(e.key.toLowerCase())
      )
        return
      const fireKey = e.key.toLowerCase() === 'f' ? 'F' : e.code
      const enter = fireKey === 'Enter' && target.closest('[data-transport]')
      if (fireKey === 'Space' || fireKey === 'F' || enter) {
        if (fireKey === 'Space' && target.closest('button:not([data-transport])')) return
        e.preventDefault()
        if (e.repeat || press.current) return
        if (firing) return stop()
        beginPress(fireKey)
        return
      }
      if (/^[a-z]$/i.test(e.key)) {
        const shortcut = e.key.toUpperCase()
        // S also silences a tail, even when the button is ready to fire again.
        if (shortcut === 'S' && (started || loading)) {
          e.preventDefault()
          if (!e.repeat) stop()
          return
        }
        const button = Array.from(
          document.querySelectorAll<HTMLButtonElement>(
            'main button[aria-keyshortcuts~="' + shortcut + '"]',
          ),
        ).find((b) => !b.disabled && b.getClientRects().length)
        if (button) {
          e.preventDefault()
          if (!e.repeat) button.click()
          return
        }
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        if (target.closest('[role="slider"]')) return
        e.preventDefault()
        if (e.repeat) return
        step(e.key === 'ArrowRight' ? 1 : -1)
      }
    }
    function up(e: KeyboardEvent) {
      if (press.current?.input !== (e.key.toLowerCase() === 'f' ? 'F' : e.code)) return
      e.preventDefault()
      releasePress()
    }
    function cancel() {
      if (press.current !== null) stop()
    }
    function visibility() {
      if (!document.hidden) return
      if (emergency.current || looping.current) stop()
      else cancel()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', cancel)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', cancel)
      document.removeEventListener('visibilitychange', visibility)
    }
  })
  useEffect(() => {
    function restore() {
      stop()
      urls.cancel()
      const { preset, config, explicit: full, autoTension } = decode(location.search)
      ramp.enabled = autoTension
      setAuto(autoTension)
      resetTension(config.tension)
      explicit.current = full
      latest.current = config
      setParams(config)
      setSeedText(String(config.seed))
      setPreset(preset)
      setTopOnly(topPresets.includes(preset))
      setLinked(false)
      setCopied(false)
    }
    function keyEnd(e: KeyboardEvent) {
      if (!(e.target instanceof HTMLInputElement)) urls.finish()
    }
    window.addEventListener('blur', urls.finish)
    window.addEventListener('popstate', restore)
    window.addEventListener('pointerup', urls.finish)
    window.addEventListener('pointercancel', urls.finish)
    window.addEventListener('keyup', keyEnd)
    return () => {
      window.removeEventListener('blur', urls.finish)
      window.removeEventListener('popstate', restore)
      window.removeEventListener('pointerup', urls.finish)
      window.removeEventListener('pointercancel', urls.finish)
      window.removeEventListener('keyup', keyEnd)
    }
  }, [urls])
  async function share() {
    try {
      const url = new URL(location.href)
      url.search = encode(preset, latest.current, explicit.current, ramp.enabled)
      await navigator.clipboard.writeText(url.href)
      setLinked(true)
      setTimeout(() => setLinked(false), 1600)
    } catch {
      setError('Allow clipboard access to copy the link.')
    }
  }
  function update(change: Partial<Patch>, base = preset, gesture = '') {
    // A full-note bell follows the duration fader. Leave deliberately
    // narrower spans alone and respect explicit patches when loading.
    const prev = latest.current
    if (change.duration !== undefined && !change.modulation && prev.modulation) {
      for (const k of Object.keys(prev.modulation) as (keyof Settings)[]) {
        const lane = prev.modulation[k]
        if (lane?.shape === 'bell' && lane.period === prev.duration) {
          change.modulation ??= { ...prev.modulation }
          change.modulation[k] = { ...lane, period: change.duration }
        }
      }
    }
    const next = { ...prev, ...change }
    if (!next.modulation || !Object.keys(next.modulation).length) delete next.modulation
    urls.write(encode(base, next, explicit.current, ramp.enabled), gesture)
    setLinked(false)
    latest.current = next
    if (change.tension !== undefined && !ramp.critical) {
      ramp.reset(next.tension)
      showTension(null)
    }
    setParams(next)
    setCopied(false)
    if (started) {
      if ('space' in change || 'duration' in change || 'seed' in change || 'pulses' in change)
        stop()
      else engine.current?.set(change)
    }
  }
  function load(name: Preset, reset = false) {
    if (!name) return
    setPreset(name)
    explicit.current = false
    const config = labPreset(name, reset ? undefined : latest.current)
    setSeedText(String(config.seed))
    update({ ...config, modulation: config.modulation ?? {} }, name)
  }
  function seed(value: string, typing = false) {
    if (!/^\d{0,10}$/.test(value) || Number(value) > 4294967295) return
    setSeedText(value)
    if (value) update({ seed: Number(value) }, preset, typing ? 'seed' : '')
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(params, null, 2))
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setError('Allow clipboard access to copy the settings.')
    }
  }
  function download(samples: Float32Array, name: string) {
    const url = URL.createObjectURL(new Blob([encodeWav(samples)], { type: 'audio/wav' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'flatumatrix-' + name + '.wav'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  function saveTake() {
    const samples = new Float32Array(take.reduce((n, part) => n + part.length, 0))
    let offset = 0
    for (const part of take) {
      samples.set(part, offset)
      offset += part.length
    }
    download(samples, 'live')
  }

  function step(direction: -1 | 1) {
    const bank = topOnly ? topPresets : order
    const held = press.current
    load(bank[(bank.indexOf(preset) + direction + bank.length) % bank.length])
    press.current = held
    transport.current?.focus({ preventScroll: true })
    void start()
  }
  const resetParams = (
    <Button
      className="reset-params"
      aria-keyshortcuts="R"
      variant="outline"
      size="sm"
      title={`Restore ${modes[preset]} defaults, including room, seed and modulation`}
      disabled={!modified && !explicit.current}
      onClick={() => {
        load(preset, true)
        transport.current?.focus({ preventScroll: true })
      }}
    >
      <RotateCcw />{' '}
      <span>
        <u>R</u>eset params
      </span>
    </Button>
  )
  function fireButton(primary = false) {
    return (
      <Button
        className="play"
        data-firing={firing}
        ref={primary ? transport : undefined}
        data-transport=""
        aria-label={firing ? 'Stop' : 'Fire'}
        title={
          loop
            ? 'Loop · Fire, Space or F toggles sustain'
            : 'Tap Fire, Space or F to play. Hold to sustain.'
        }
        aria-keyshortcuts={started ? 'Space F S' : 'Space F'}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          if (firing) return stop()
          if (press.current) return
          e.currentTarget.setPointerCapture(e.pointerId)
          beginPress(e.pointerId)
        }}
        onPointerUp={(e) => {
          if (press.current?.input === e.pointerId) releasePress()
        }}
        onLostPointerCapture={(e) => {
          if (press.current?.input === e.pointerId) stop()
        }}
        onClick={(e) => {
          // Pointer gestures already ran on press. Keep native keyboard
          // activation, hotkeys and assistive clicks working.
          if (e.detail === 0) firing ? stop() : void start()
        }}
      >
        {firing ? <Square fill="currentColor" /> : <Play fill="currentColor" />}
        {firing ? (
          <b>
            <u>S</u>top
          </b>
        ) : (
          <b>
            <u>F</u>ire
          </b>
        )}
      </Button>
    )
  }
  return (
    <EvaShell theme="original" postProcessing={false} className={'flight-console phase-' + phase}>
      <SideRails live={!!started} />
      <main data-live={!!started}>
        <header>
          <Boot stop={stop} analyser={started ? analyser.current : null} />
          <Moisture ref={reservoir} onPhase={onPhase} />
          <Guide openInstall={examples.openInstall} />
        </header>
        <Scope
          fire={fireButton()}
          slow={slow}
          onSlowChange={changeSpeed}
          params={params}
          started={started}
          live={live}
          analyser={analyser}
        />
        <Plate className="transport">
          <div className="actions">
            {fireButton(true)}
            <Toggle
              variant="outline"
              pressed={loop}
              onPressedChange={changeLoop}
              aria-label="Loop"
              title="Loop · sustain until stopped"
            >
              <Repeat2 />
            </Toggle>
            <Toggle
              className="route-toggle"
              pressed={editMotion}
              onPressedChange={(open) => {
                setEditMotion(open)
                transport.current?.focus({ preventScroll: true })
              }}
              aria-label="Modulation"
              aria-keyshortcuts="M"
              title="Modulation · shape any setting over time"
            >
              <Activity />{' '}
              <span>
                <u>M</u>od
              </span>
              {params.modulation && <b>{Object.keys(params.modulation).length}</b>}
            </Toggle>
          </div>
          <div className="bank">
            <span className="bank-label">
              <u>P</u>reset{modified && <small> · Edited</small>}
            </span>
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous preset"
              onClick={() => step(-1)}
            >
              <ChevronLeft />
            </Button>
            <PresetBrowser
              preset={preset}
              topOnly={topOnly}
              onSelect={(name, ranked) => {
                setTopOnly(ranked)
                load(name)
              }}
              restoreFocus={() => transport.current?.focus({ preventScroll: true })}
            />
            <Button variant="outline" size="icon" aria-label="Next preset" onClick={() => step(1)}>
              <ChevronRight />
            </Button>
          </div>
          {resetParams}
          <div className="pulses">
            <Select
              value={String(params.pulses)}
              onValueChange={(v) => {
                update({ pulses: Number(v) })
                selected.current = true
              }}
            >
              <SelectTrigger aria-label="Pressure pulses" className="bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent onCloseAutoFocus={restoreFocus}>
                {Array.from({ length: 8 }, (_, i) => (
                  <SelectItem value={String(i + 1)} key={i}>
                    {i + 1} {i ? 'pulses' : 'pulse'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="seed">
            <Label htmlFor="seed" className="mr-1">
              Seed
            </Label>
            <Input
              id="seed"
              className="w-29 font-mono tabular-nums"
              inputMode="numeric"
              value={seedText}
              onChange={(e) => seed(e.target.value, true)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
              onBlur={() => {
                urls.finish()
                setSeedText(String(params.seed))
              }}
            />
            <Button
              variant="outline"
              size="icon"
              aria-label="Randomize seed"
              title="Randomize seed"
              onClick={() => seed(String(crypto.getRandomValues(new Uint32Array(1))[0]))}
            >
              <Shuffle />
            </Button>
          </div>
          <div className="exports">
            <Button
              variant="outline"
              size="icon"
              aria-label="Copy link"
              title={linked ? 'Link copied' : 'Copy link to this sound'}
              onClick={share}
            >
              {linked ? <Check /> : <Link2 />}
            </Button>
            <Button
              variant="outline"
              title="Copy JSON"
              aria-label="Copy JSON"
              size="icon"
              onClick={copy}
            >
              {copied ? <Check /> : <Copy />}
            </Button>
            <Button
              variant="outline"
              onClick={saveTake}
              disabled={!take.length}
              aria-label="Save last take"
              title="Save last take"
            >
              <AudioLines />
              <span>Save last take</span>
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                download(
                  render(params),
                  preset + '-' + params.seed + (params.reverb ? '-' + params.space : ''),
                )
              }
              aria-keyshortcuts="E"
              title="Render the current settings including room decay"
            >
              <Download />
              <b>
                <u>E</u>xport WAV
              </b>
            </Button>
          </div>
        </Plate>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {editMotion ? (
          <Motion
            params={params}
            labels={labels}
            live={started ? live : null}
            change={(modulation, gesture) => {
              update({ modulation }, preset, gesture)
              if (!gesture) transport.current?.focus({ preventScroll: true })
            }}
            close={() => {
              setEditMotion(false)
              transport.current?.focus({ preventScroll: true })
            }}
          />
        ) : (
          <div className="modules">
            <ToggleGroup
              className="bank-tabs"
              aria-label="Control bank"
              type="single"
              value={bank}
              onValueChange={(v) => {
                if (v) setBank(v)
              }}
            >
              {groups.map(([name]) => (
                <ToggleGroupItem key={name} value={name}>
                  {name}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {examples.pane}
            {groups.map(([group, keys]) => (
              <Bank key={group} name={group} selected={group === bank}>
                {group === 'Reverb' && (
                  <Select
                    value={params.space}
                    onValueChange={(value) => {
                      if (!Object.hasOwn(spaces, value)) return
                      const space = value as Space
                      update({
                        space,
                        reverb: params.reverb || (space === 'studio' ? portaPottyMix : 0.32),
                        reverbDecay: 0.5,
                        reverbTone: spaces[space].tone,
                      })
                      selected.current = true
                    }}
                  >
                    <SelectTrigger className="w-full" aria-label="Reverb preset">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent onCloseAutoFocus={restoreFocus}>
                      {Object.entries(spaces).map(([value, space]) => (
                        <SelectItem value={value} key={value}>
                          {space.label}
                          <span className="room-time">{space.seconds.toFixed(2)} s</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                {keys.map((k) => {
                  const duration = k === 'duration',
                    value =
                      k === 'tension' && tensionPercent !== null
                        ? tensionPercent
                        : Math.round(params[k] * 100)
                  const text =
                    k === 'reverbDecay'
                      ? decaySeconds(params.space, params.reverbDecay).toFixed(2) + ' s'
                      : duration
                        ? params.duration.toFixed(2) + ' s'
                        : value + '%'
                  return (
                    <Fader
                      key={k}
                      id={k}
                      label={labels[k]}
                      accessory={
                        k === 'tension' && (
                          <Label
                            className="auto-tension"
                            title="Hold Fire, F or Space for 1 s. Above the red line, tension rises with moisture to 100% until drained."
                          >
                            <Checkbox
                              aria-label="Auto Tension"
                              checked={auto}
                              onCheckedChange={(checked) => {
                                ramp.enabled = checked === true
                                setAuto(ramp.enabled)
                                resetTension()
                                urls.write(
                                  encode(preset, latest.current, explicit.current, ramp.enabled),
                                )
                                setLinked(false)
                                transport.current?.focus({ preventScroll: true })
                              }}
                            />
                            Auto<span> Tension</span>
                          </Label>
                        )
                      }
                      modulated={!!params.modulation?.[k]}
                      text={text}
                      value={value}
                      min={duration ? 5 : 0}
                      max={duration ? Math.max(400, value) : 100}
                      onChange={(v) => update({ [k]: v / 100 }, preset, k)}
                    />
                  )
                })}
              </Bank>
            ))}
          </div>
        )}
        <div className="hints">
          <div>
            <Kbd>←</Kbd>
            <Kbd>→</Kbd> Presets
          </div>
          <div>
            <Kbd>Space</Kbd> / <Kbd>F</Kbd> {loop ? 'Toggle sustain' : 'Hold to sustain'}
          </div>
          <Fader
            id="volume"
            label="Volume"
            modulated={!!params.modulation?.volume}
            text={Math.round(params.volume * 100) + '%'}
            value={Math.round(params.volume * 100)}
            onChange={(v) => update({ volume: v / 100 }, preset, 'volume')}
          />
          <Research />
          {resetParams}
          <div className="package-actions" role="group" aria-label="Project">
            {examples.dialog}
            <GitHubStar />
          </div>
        </div>
      </main>
      <Meltdown
        open={phase === 3}
        running={!!started}
        end={emergencyEnd.current}
        live={live}
        shutdown={stop}
      />
    </EvaShell>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
