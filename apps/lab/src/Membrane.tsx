import { useEffect, useRef, type RefObject } from 'react'
import type { Voice } from '@flatumatrix/core'
import { startDisplay, type View, type Update } from './flow-display'
import { wideCount, detailCount } from './flow'
import { EvaLevelBars } from '@flatumatrix/eva-ui'
import { ZoomIn } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Digits } from './components/flight'
const census = (wideCount + detailCount).toLocaleString('en-US')
export type Frame = ReturnType<Voice['inspect']>

export function Membrane({
  f,
  rate,
  macro,
  onZoom,
  active,
  perspective,
  charge,
  viscosity,
  auto,
  onManual,
  paused,
  live,
}: {
  f: Frame
  rate: View['rate']
  macro: boolean
  onZoom: () => void
  active: boolean
  paused: boolean
  auto: boolean
  onManual: () => void
  perspective: boolean
  charge: number
  viscosity: number
  live: RefObject<Frame | null> | null
}) {
  const camera = useRef({ yaw: 0.44, pitch: 0.23, direction: -1 })
  const drag = useRef({ x: 0, y: 0, moved: false })
  const host = useRef<HTMLDivElement>(null)
  const current = useRef({
    f,
    rate,
    active,
    macro,
    perspective,
    live,
    charge,
    viscosity,
    auto,
    paused,
  })
  useEffect(() => {
    current.current = { f, rate, active, macro, perspective, live, charge, viscosity, auto, paused }
  }, [f, rate, active, macro, perspective, live, charge, viscosity, auto, paused])
  useEffect(() => {
    const el = document.createElement('canvas')
    host.current!.append(el)
    const worker =
      typeof el.transferControlToOffscreen === 'function'
        ? new Worker(new URL('./flow.worker.ts', import.meta.url), { type: 'module' })
        : null
    const local = worker ? null : startDisplay(el)
    if (worker) {
      const canvas = el.transferControlToOffscreen()
      worker.postMessage(canvas, [canvas])
    }
    function send(msg: Update) {
      if (worker) worker.postMessage(msg)
      else local!.update(msg)
    }
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const observer = new IntersectionObserver(([entry]) => send({ visible: entry.isIntersecting }))
    observer.observe(el)
    const resize = new ResizeObserver(() => {
      const scale = Math.min(devicePixelRatio, 1.65)
      send({
        width: Math.round(el.clientWidth * scale),
        height: Math.round(el.clientHeight * scale),
      })
    })
    resize.observe(el)
    let id = 0,
      previous: View | undefined
    let lastTime = performance.now()
    function tick(now = lastTime) {
      const dt = Math.min(0.06, (now - lastTime) / 1000) * current.current.rate
      lastTime = now
      if (current.current.auto && current.current.perspective && !reduced.matches) {
        const c = camera.current
        if (current.current.macro) {
          if (Math.abs(c.yaw) >= 1.14) c.direction = -Math.sign(c.yaw)
          else if (Math.abs(c.yaw) < 0.44) c.direction = Math.sign(c.yaw) || 1
          c.yaw += dt * c.direction * 0.094
          c.pitch += (0.23 + 0.14 * Math.sin(c.yaw * 4) - c.pitch) * dt
        } else {
          if (Math.abs(c.yaw) >= 0.66) c.direction = -Math.sign(c.yaw)
          c.yaw +=
            c.direction * dt * (0.036 + 0.072 * Math.cos(Math.min(0.66, Math.abs(c.yaw)) * 2.38))
          c.pitch += (0.18 + 0.11 * Math.sin(c.yaw * 4) - c.pitch) * dt
        }
      }
      const { active, live, f, perspective, paused, macro } = current.current
      const { yaw, pitch } = camera.current
      const frame = live?.current ?? f
      if (
        !previous ||
        frame !== previous.f ||
        yaw !== previous.yaw ||
        pitch !== previous.pitch ||
        current.current.charge !== previous.charge ||
        current.current.viscosity !== previous.viscosity ||
        perspective !== previous.perspective ||
        macro !== previous.macro ||
        active !== previous.active ||
        current.current.rate !== previous.rate ||
        !!live !== previous.playing ||
        paused !== previous.paused ||
        reduced.matches !== previous.still
      ) {
        previous = {
          f: frame,
          rate: current.current.rate,
          macro,
          playing: !!live,
          active,
          paused,
          perspective,
          still: reduced.matches,
          yaw,
          pitch,
          charge: current.current.charge,
          viscosity: current.current.viscosity,
        }
        send(previous)
      }
      id = requestAnimationFrame(tick)
    }
    tick()
    return () => {
      cancelAnimationFrame(id)
      observer.disconnect()
      resize.disconnect()
      worker?.terminate()
      local?.dispose()
      el.remove()
    }
  }, [])
  return (
    <>
      <div className="orbit-marks" aria-hidden="true">
        <i />
        <i />
      </div>
      <div
        ref={host}
        className="orbit"
        data-3d={perspective}
        title={perspective ? 'Drag to orbit · Double-click to recenter' : undefined}
        onPointerDown={(e) => {
          if (e.isPrimary && e.button === 0) {
            drag.current = { x: e.clientX, y: e.clientY, moved: false }
            if (perspective) {
              const surface = (e.target as Element).closest('button') ?? e.currentTarget
              surface.setPointerCapture(e.pointerId)
            }
          }
        }}
        onPointerMove={(e) => {
          if (
            perspective &&
            e.isPrimary &&
            e.buttons & 1 &&
            (e.target as Element).hasPointerCapture(e.pointerId)
          ) {
            if (!drag.current.moved) {
              if (Math.hypot(e.clientX - drag.current.x, e.clientY - drag.current.y) < 4) return
              onManual()
            }
            const c = camera.current
            const sensitivity = Math.min(0.014, 5 / e.currentTarget.clientWidth)
            c.yaw = Math.max(
              -1.3,
              Math.min(1.3, c.yaw - (e.clientX - drag.current.x) * sensitivity),
            )
            c.pitch = Math.max(
              -1,
              Math.min(1, c.pitch - (e.clientY - drag.current.y) * sensitivity),
            )
            drag.current = { x: e.clientX, y: e.clientY, moved: true }
          }
        }}
        onDoubleClick={() => {
          camera.current = { yaw: 0.44, pitch: 0.23, direction: -1 }
        }}
        role="group"
        aria-label="Projected fluid flow through the moving membrane"
      >
        <Button
          variant="ghost"
          className="sight"
          aria-label={macro ? 'Zoom out of the seal' : 'Zoom into the seal'}
          aria-keyshortcuts="Z"
          title={macro ? 'Drag to orbit · Click to zoom out (Z)' : 'Zoom into the seal (Z)'}
          onClick={(e) => {
            if (e.detail) e.currentTarget.blur()
            if (e.detail && drag.current.moved) return
            onZoom()
          }}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <span>
            <ZoomIn />
            <b>
              <u>Z</u>oom
            </b>
          </span>
        </Button>
      </div>
      {macro && (
        <div className="seal-data">
          <span className="tracer-count">
            Tracers <b>{census}</b>
          </span>
          <span>
            Film <b>{f.film.toFixed(3)}</b>
          </span>
          <span>
            Leak <b>{f.leakage.toFixed(3)}</b>
          </span>
        </div>
      )}
      <span className="callout pressure">
        {active ? 'Pressure' : 'Charge'} &nbsp;{(active ? f.pressure : charge).toFixed(3)}
      </span>
      <span className="callout opening">Aperture &nbsp;{f.opening.toFixed(3)}</span>
      <div className="frequency">
        <div>
          <i className="stripes" />
          <Digits value={f.frequencyHz.toFixed(1)} /> Hz
        </div>
        <span>Drive frequency</span>
      </div>
      <div className="nozzle-id" data-emitting={!!live}>
        <span lang="ja">{live ? '放出中' : macro ? '精密検査' : '流路断面'}</span>{' '}
        {macro ? 'Sphinctron / Audit' : 'Sphinctron “Valve”'}
      </div>
      <EvaLevelBars
        className="sensors"
        aria-label="Local conditions"
        max={1}
        segments={6}
        columns={[
          { key: 'pressure', label: 'P', value: f.pressure },
          { key: 'aperture', label: 'GAP', value: f.opening, max: 2.8 },
          { key: 'flow', label: 'Q', value: f.flow, tone: 'amber' },
          { key: 'film', label: 'FILM', value: f.film },
          { key: 'vent', label: 'VENT', value: f.vent, tone: 'amber' },
        ]}
      />
      <div className="flux">
        <span lang="ja">流量</span> “Valve” flow <strong>{f.flow.toFixed(3)}</strong>
      </div>
    </>
  )
}
