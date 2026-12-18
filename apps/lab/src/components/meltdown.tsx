import { useEffect, useState, type RefObject } from 'react'
import { EvaEmergency, playSfx } from '@flatumatrix/eva-ui'
import { spaces } from '@flatumatrix/core'
import { RadioTower } from 'lucide-react'
import type { Frame } from '../Membrane'
import { fadeSeconds } from '../reservoir'

type Signal = RefObject<Frame | null>
type Playback = { live: Signal; end: number; running: boolean }

// The display and warning cues follow the worklet clock. No UI timer controls audio gain.
function Mix({ live, running, end }: Playback) {
  const [frame, setFrame] = useState(live.current)
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => setFrame(live.current), 50)
    return () => clearInterval(id)
  }, [live, running])
  const fading = running && (frame?.time ?? 0) >= end - fadeSeconds
  const mix = Math.round(100 * (frame?.reverbMix ?? 0))
  const value = running ? (fading ? Math.round(100 * (frame?.volume ?? 0)) : mix) : 0
  const status = !running
    ? 'Fire offline'
    : fading
      ? 'Fading out'
      : mix === 100
        ? 'Full reverb'
        : 'Fire locked on'
  useEffect(() => {
    if (!running || fading) return
    const warning = window.setInterval(() => playSfx('alert'), 1200)
    return () => clearInterval(warning)
  }, [running, fading])
  return (
    <>
      <span className="meltdown-state">
        <span>
          <RadioTower aria-hidden="true" /> {status}
        </span>
        <span>
          Moisture <b>100%</b>
        </span>
      </span>
      <span className="meltdown-mix">
        <span>
          {spaces.longHall.label}
          <span className="meltdown-quantity">{fading || !running ? 'Volume' : 'Mix'}</span>
        </span>
        <strong>{value}%</strong>
        <span className="meltdown-track" aria-hidden="true">
          <i style={{ width: value + '%' }} />
        </span>
      </span>
      <span className="meltdown-note">
        {running
          ? fading
            ? 'Output fading.'
            : 'Automatic fade armed.'
          : 'Drain to resume testing.'}
        {running && <span className="meltdown-shortcut"> Press Esc to stop early.</span>}
      </span>
    </>
  )
}

export function Meltdown({
  open,
  shutdown,
  ...playback
}: Playback & { open: boolean; shutdown: () => void }) {
  return (
    <EvaEmergency
      open={open}
      onOpenChange={(next) => {
        if (!next) shutdown()
      }}
      sound
      igniteMs={700}
      from="center"
      pulse="breathe"
      label="MELTDOWN"
      code="IAF / H₂O–100"
      acknowledgeLabel={playback.running ? 'Shut down & drain' : 'Drain & reset'}
      message={open && <Mix {...playback} />}
    />
  )
}
