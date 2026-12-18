import { useEffect, useRef, useState } from 'react'
import { WaveBands } from '../wave-bands'

export function WaveMonitor({ analyser }: { analyser: AnalyserNode | null }) {
  const paths = useRef<SVGGElement>(null)
  const [model] = useState(() => new WaveBands())
  useEffect(() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const samples = new Float32Array(2048)
    let request = 0,
      last = 0
    function draw(now: number) {
      const still = reduced.matches && !analyser
      const step = 1000 / 120
      if (!last || now - last >= step * (analyser ? 2 : 4) - 1 || still) {
        if (analyser) {
          analyser.getFloatTimeDomainData(samples)
          model.listen(samples)
        }
        const ticks = still || !last ? 12 : Math.min(12, Math.round((now - last) / step))
        for (let i = ticks - 1; i >= 0; i--)
          model.step(still ? 0 : (now - i * step) / 1000, !!analyser)
        last = now
        model.lines.forEach((line, band) => {
          let path = 'M0 21'
          for (let i = 1; i < line.length; i++)
            path += 'L' + i * 2 + ' ' + (21 + line[i]).toFixed(1)
          paths.current?.children[band].setAttribute('d', path)
        })
      }
      if (!still) request = requestAnimationFrame(draw)
    }
    function restart() {
      cancelAnimationFrame(request)
      last = 0
      draw(performance.now())
    }
    restart()
    reduced.addEventListener('change', restart)
    return () => {
      cancelAnimationFrame(request)
      reduced.removeEventListener('change', restart)
    }
  }, [analyser, model])
  return (
    <svg viewBox="0 0 280 42" fill="none" stroke="currentColor" preserveAspectRatio="none">
      <path d="M0 21H280M36 0V42M140 0V42M244 0V42" opacity=".5" strokeDasharray="2 3" />
      <g ref={paths}>
        <path stroke="var(--mint)" strokeWidth="1.65" />
        <path opacity=".8" strokeWidth="1.2" />
        <path opacity=".65" stroke={analyser ? 'var(--gold)' : 'currentColor'} />
      </g>
      <path
        d="M0 0H9M0 0V9M280 0H271M280 0V9M0 42V33M0 42H9M280 42H271M280 42V33"
        strokeWidth="3"
      />
    </svg>
  )
}
