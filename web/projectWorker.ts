import { projectEngine } from '../projectAudio'

self.onmessage = ({ data }) => {
  try {
    const wav = projectEngine(data.module, data.bytes).wav(data.seconds, data.key)
    self.postMessage({ wav }, { transfer: [wav.buffer] })
  } catch (error) {
    self.postMessage({ error: String(error) })
  }
}
