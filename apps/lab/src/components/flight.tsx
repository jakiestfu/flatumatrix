import { WaveMonitor } from './WaveMonitor'
import type { ReactNode } from 'react'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Slider } from './ui/slider'
import { Label } from './ui/label'

// Instrument markings outside the working area, on wide displays only.
export function SideRails({ live }: { live: boolean }) {
  return (
    <div className="side-rails" aria-hidden="true" data-live={live}>
      {['音響実験室', '圧力制御'].map((label, i) => (
        <div className="side-rail" key={label}>
          <div className="rail-dial" />
          <div className="rail-spine">
            <i className="stripes" />
            <small>{i ? 'OUT' : 'IN'} / IAF–01</small>
            <b lang="ja">{label}</b>
            <small>{i ? 'EXHAUST' : 'INTAKE'}</small>
            <i className="stripes" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function Plate({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <Card className={'panel ' + className}>
      <div className="face">{children}</div>
    </Card>
  )
}

export function Bank({
  name,
  children,
  selected,
}: {
  name: string
  children: ReactNode
  selected: boolean
}) {
  return (
    <Plate className={selected ? 'module selected' : 'module'}>
      <h2>
        <span>{name}</span>
        <i className="stripes" />
      </h2>
      <div className="knobs">{children}</div>
    </Plate>
  )
}

export function Fader({
  id,
  modulated = false,
  label,
  accessory,
  text,
  value,
  max = 100,
  min = 0,
  onChange,
}: {
  id: string
  modulated?: boolean
  label: string
  accessory?: ReactNode
  text: string
  value: number
  max?: number
  min?: number
  onChange: (v: number) => void
}) {
  return (
    <div className="fader" data-modulated={modulated}>
      <div>
        <Label id={id}>{label}</Label>
        {accessory}
        <output>{text}</output>
      </div>
      <Slider
        aria-labelledby={id}
        aria-valuetext={text}
        min={min}
        max={max}
        value={[value]}
        onValueChange={([v]) => onChange(v)}
      />
    </div>
  )
}

const glyphs = [
  'abcdef',
  'bc',
  'abged',
  'abgcd',
  'fgbc',
  'afgcd',
  'afgecd',
  'abc',
  'abcdefg',
  'afgbcd',
]
const segments = ['M3 2H15', 'M16 3V14', 'M16 16V27', 'M3 28H15', 'M2 16V27', 'M2 3V14', 'M3 15H15']
export function Digits({ value }: { value: string }) {
  return (
    <span className="digits" role="img" aria-label={value}>
      {[...value.padStart(6)].map((ch, i) =>
        ch === '.' ? (
          <i key={i} />
        ) : (
          <svg viewBox="0 0 18 30" key={i} aria-hidden>
            {segments.map((d, n) => (
              <path
                d={d}
                key={n}
                opacity={ch === ' ' ? 0.05 : glyphs[+ch]?.includes('abcdefg'[n]) ? 1 : 0.075}
              />
            ))}
          </svg>
        ),
      )}
    </span>
  )
}

export function Crest() {
  return (
    <svg viewBox="-48 -46 96 92" fill="currentColor" aria-hidden>
      {[1, -1].map((dir) => (
        <g key={dir} transform={'scale(' + dir + ' 1)'}>
          <path d="M0-44C-4-35-5-25-5 4L-10 14V25L-3 20 0 37Z" />
          {Array.from({ length: 11 }, (_, i) => (
            <path
              key={i}
              transform={'rotate(' + (i * 13 - 49) + ')'}
              d="M-37 0Q-44-4-42-14Q-37-9-37 0Q-31-3-31-11Q-37-6-37 0"
            />
          ))}
        </g>
      ))}
      <ellipse
        rx="32"
        ry="8"
        transform="rotate(-30)"
        stroke="currentColor"
        strokeWidth="2"
        fill="none"
      />
    </svg>
  )
}

export function TerminalWordmark() {
  return (
    <span className="terminal-wordmark">
      <span className="signal-type" data-echo="Fluid Acoustics">
        <span>Fluid</span> <span>Acoustics</span>
        <i className="stripes" aria-hidden="true" />
      </span>
      <span className="signal-type" data-echo="Research Terminal">
        <span>Research</span> <span>Terminal</span>
      </span>
    </span>
  )
}

export function InstrumentId({
  version,
  boot,
  analyser,
}: {
  version: string
  boot: () => void
  analyser: AnalyserNode | null
}) {
  return (
    <Plate className="identity">
      <svg
        className="mark"
        viewBox="-51 -51 102 102"
        fill="none"
        stroke="currentColor"
        aria-hidden="true"
      >
        <circle r="47" strokeWidth="4" strokeDasharray="1.25 3.67" />
        <circle r="41" opacity=".6" />
        <circle r="35" className="dial-spin" strokeWidth="3" strokeDasharray="55 20 8 27" />
        <path d="M-50 0h13M37 0h13M0 -50v13M0 37v13" strokeWidth="2" />
        <path
          d="M-31 0H-14L-6 -22L4 22L12 0H31M-26 -10H-16L-10 -25M10 25L16 10H26"
          stroke="var(--red)"
          strokeWidth="4"
        />
      </svg>
      <div className="id-code">
        <small>音響実験室　//　IAF–01</small>
        <h1>
          <TerminalWordmark />
        </h1>
      </div>
      <div className="timing" aria-hidden="true">
        <div>
          OSC–01 <i /> <span>SYNC</span>
        </div>
        <WaveMonitor analyser={analyser} />
        <div>
          48.000 KHZ <i /> PCM–16
        </div>
      </div>
      <Button
        variant="ghost"
        className="revision"
        aria-label="Boot sequence"
        title="Replay boot sequence with sound (B)"
        aria-keyshortcuts="B"
        onClick={boot}
      >
        <span>Flatumatrix v{version}</span>
        <i />
        <span>SYS. </span>
        <b>
          RE<u>B</u>OOT
        </b>
      </Button>
    </Plate>
  )
}
