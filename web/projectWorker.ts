import { projectEngine, projectWav } from '../projectAudio'

self.onmessage = ({ data }) => {
  try {
    const pcm = projectEngine(data.module, data.bytes).render(data.seconds, data.key)
    const wav = projectWav(pcm)
    self.postMessage({ wav }, { transfer: [wav.buffer] })
  } catch (error) {
    self.postMessage({ error: String(error) })
  }
}
