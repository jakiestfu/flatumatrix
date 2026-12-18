import { useImperativeHandle, useState, type Ref } from 'react'
import { EvaProgress } from '@flatumatrix/eva-ui'
import { Droplets } from 'lucide-react'
import { Button } from './ui/button'
import { Plate } from './flight'

import { Tank, phases, phaseOf } from '../reservoir'
export type Reservoir = Pick<Tank, 'start' | 'sample' | 'drain'>
export function Moisture({
  ref,
  onPhase,
}: {
  ref: Ref<Reservoir>
  onPhase: (phase: number) => void
}) {
  const [tank] = useState(() => new Tank())
  const [value, setValue] = useState(0)
  function drain() {
    tank.drain()
    onPhase(0)
    setValue(0)
  }
  useImperativeHandle(ref, () => ({
    drain,
    start() {
      tank.start()
    },
    sample(seconds, wetness) {
      const next = tank.sample(seconds, wetness)
      if (next !== value) {
        if (phaseOf(next) !== phaseOf(value)) onPhase(phaseOf(next))
        setValue(next)
      }
      return tank.fill
    },
  }))
  return (
    <Plate className="moisture">
      <div className="tank-head">
        <span>
          <Droplets /> Moisture
        </span>
        <strong key={phaseOf(value)}>{phases[phaseOf(value)]}</strong>
        <span className="percent">{value}%</span>
      </div>
      <div className="tank-row">
        <EvaProgress value={value} aria-label="Moisture capacity" size="lg" />
        <Button
          size="sm"
          variant="ghost"
          aria-label="Drain moisture"
          aria-keyshortcuts="D"
          title="Drain moisture and reset alert"
          disabled={!value}
          onClick={drain}
        >
          Drain
        </Button>
      </div>
    </Plate>
  )
}
