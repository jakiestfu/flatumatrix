import { startDisplay, type Update } from './flow-display'
let display: ReturnType<typeof startDisplay>
self.onmessage = ({ data }: MessageEvent<OffscreenCanvas | Update>) => {
  if (data instanceof OffscreenCanvas) display = startDisplay(data)
  else display.update(data)
}
