import { Voice } from '@flatumatrix/core'
import { processorName, type Command } from './messages.js'

// Web Audio worklet globals are outside the DOM's main-thread declaration set.
declare const sampleRate: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(name: string, ctor: typeof Processor): void

class Processor extends AudioWorkletProcessor {
  private voice?: Voice
  private id = 0
  private observe = false
  private capture?: Float32Array
  private used = 0
  private nextReport = 0
  private outputFrames = 0
  private halfSpeed = false
  private source = new Float32Array(64)
  private previous = 0
  private pendingSample = false
  private alive = true
  private last = 0
  private tail = 0
  private remaining = 0
  private fade = Math.ceil(0.005 * sampleRate)
  constructor() {
    super()
    this.port.onmessage = ({ data }: MessageEvent<Command>) => {
      if (data.type === 'rate') {
        this.halfSpeed = data.value === 0.5
        return
      }
      if (data.type === 'dispose') {
        this.alive = false
        this.voice = undefined
        return
      }
      if (data.type === 'release') {
        this.voice?.releaseHold(data.finish)
        return
      }
      if (data.type === 'set') {
        this.voice?.set(data.patch)
        return
      }
      this.capture = undefined
      this.used = 0
      this.tail = this.last
      this.remaining = this.fade
      this.voice = undefined
      if (data.type === 'start') {
        if (data.capture) this.capture = new Float32Array(4096)
        this.id = data.id
        this.observe = data.observe
        this.nextReport = 0
        this.outputFrames = 0
        this.previous = 0
        this.pendingSample = false
        this.voice = new Voice(data.settings, sampleRate)
        if (data.held) this.voice.hold()
      }
    }
  }
  // Interpolate the rendered signal, including the room. The model clock
  // advances only for source samples, even when switching rates mid-hold.
  private render(voice: Voice, out: Float32Array) {
    let written = 0
    if (this.pendingSample) {
      out[written++] = this.previous
      this.pendingSample = false
    }
    if (!this.halfSpeed) {
      written += voice.process(written ? out.subarray(written) : out)
      if (written) this.previous = out[written - 1]
      return written
    }
    const needed = Math.ceil((out.length - written) / 2)
    if (this.source.length !== needed) this.source = new Float32Array(needed)
    const n = voice.process(this.source)
    for (let i = 0; i < n; i++) {
      const next = this.source[i]
      out[written++] = (this.previous + next) * 0.5
      if (written < out.length) out[written++] = next
      else this.pendingSample = true
      this.previous = next
    }
    out.fill(0, written)
    return written
  }
  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    if (!this.alive) return false
    const out = outputs[0]?.[0]
    if (!out) return true
    let count = 0
    if (this.voice) count = this.render(this.voice, out)
    else out.fill(0)
    this.outputFrames += count
    const finished = this.voice?.done && !this.pendingSample
    for (let i = 0; i < out.length && this.remaining > 0; i++) {
      const mix = this.remaining-- / this.fade
      if (this.tail !== 0) out[i] = mix * this.tail + (1 - mix) * out[i]
    }
    this.last = out[out.length - 1]
    if (this.capture && this.voice) {
      for (let i = 0; i < count; i++) {
        this.capture[this.used++] = out[i]
        if (this.used === this.capture.length) {
          // MessagePort clones the block, so the worklet can reuse the buffer.
          this.port.postMessage({ id: this.id, chunk: this.capture })
          this.used = 0
        }
      }
      if (finished && this.used)
        this.port.postMessage({ id: this.id, chunk: this.capture.slice(0, this.used) })
    }
    if (this.voice && this.observe && this.outputFrames >= this.nextReport) {
      this.port.postMessage({
        id: this.id,
        frame: { ...this.voice.inspect(), ...this.voice.readFlowWindow() },
      })
      this.nextReport = ((Math.floor((this.outputFrames * 60) / sampleRate) + 1) * sampleRate) / 60
    }
    if (finished) {
      this.port.postMessage(this.id)
      this.voice = undefined
    }
    return true
  }
}
registerProcessor(processorName, Processor)
