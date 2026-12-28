import { pitches } from '../tuning'
import { renderRecord } from '../record'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Pause, Play, Repeat2, Volume2, VolumeX, AudioWaveform } from 'lucide-react'
import { frequencies } from '../settings'
import { hasModulation, type Mix } from '../mix'
import previewUrl from './preview.ts?worker&url'
import { Wave } from './Wave'

function clock(value: number) {
  return [Math.floor(value / 60), Math.floor(value % 60)]
    .map((v) => String(v).padStart(2, '0'))
    .join(':')
}

function track(progress: number): CSSProperties {
  return { '--fill': progress * 100 + '%' } as CSSProperties
}

export function Player({ mix, seconds }: { mix: Mix; seconds: number }) {
  const audio = useRef<AudioContext | null>(null)
  const wasm = useRef<WebAssembly.Module | null>(null)
  const module = useRef<Promise<void> | null>(null)
  const node = useRef<AudioWorkletNode | null>(null)
  const gain = useRef<GainNode | null>(null)
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [repeat, setRepeat] = useState(true)
  const [volume, setVolume] = useState(35)
  const [muted, setMuted] = useState(false)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(false)
  const live = frequencies.flatMap((_, i) => mix.levels[i] > 0 ? pitches(i,mix.tuning?.[i]) : [])
  const hz = live.reduce<number>((sum, n) => sum + n, 0) / (live.length || 1)

  function pause() {
    const ctx = audio.current,
      level = gain.current,
      source = node.current
    if (ctx && level && source) {
      level.gain.setTargetAtTime(0, ctx.currentTime, 0.004)
      source.port.onmessage = null
      setTimeout(() => {
        source.port.postMessage({ stop: true })
        source.disconnect()
        level.disconnect()
      }, 40)
      node.current = null
      gain.current = null
    }
    setPlaying(false)
  }
  async function play() {
    setLoading(true)
    try {
      const ctx = (audio.current ??= new AudioContext({ sampleRate: 48000 }))
      await ctx.resume()
      module.current ??= ctx.audioWorklet.addModule(previewUrl)
      await module.current
      if (!wasm.current) {
        try {
          wasm.current = await WebAssembly.compileStreaming(fetch(import.meta.env.BASE_URL + 'sol.wasm'))
        } catch (error) {
          if (mix.fx) throw error
        }
      }
      const source = new AudioWorkletNode(ctx, 'preview', {
        numberOfInputs: 0,
        outputChannelCount: [2],
      })
      const level = ctx.createGain()
      level.gain.value = 0
      source.connect(level).connect(ctx.destination)
      source.port.onmessage = ({ data }) => {
        setPosition(data.position)
        if (data.ended) pause()
      }
      source.onprocessorerror = () => {
        pause()
        setError(true)
      }
      node.current = source
      gain.current = level
      source.port.postMessage({
        mix,
        seconds,
        seek: mix.fx ? 0 : position,
        repeat,
        wasm: wasm.current,
        record: mix.fx ? renderRecord(mix, seconds) : null,
      })
      setPlaying(true)
      setError(false)
    } catch {
      module.current = null
      setError(true)
    } finally {
      setLoading(false)
    }
  }
  useEffect(
    () => () => {
      void audio.current?.close()
    },
    [],
  )
  useEffect(() => {
    setPosition(0)
  }, [seconds])
  useEffect(() => {
    if (mix.fx && !wasm.current && node.current) {
      pause()
      setPosition(0)
      return
    }
    node.current?.port.postMessage({
      mix,
      seconds,
      wasm: wasm.current,
      record: mix.fx ? renderRecord(mix, seconds) : null,
    })
  }, [mix, seconds])
  useEffect(() => {
    node.current?.port.postMessage({ repeat })
  }, [repeat, playing])
  useEffect(() => {
    const ctx = audio.current
    if (ctx) gain.current?.gain.setTargetAtTime(muted ? 0 : volume / 100, ctx.currentTime, 0.005)
  }, [volume, muted, playing])
  useEffect(() => {
    if (!live.length && playing) pause()
  }, [live.length, playing])

  return (
    <section className="deck" aria-label="Preview">
      <Wave hz={hz} playing={playing} />
      <div className="readout">
        <span>{live.length === 1 ? +hz.toFixed(2) : live.length}</span> {live.length === 1 ? 'Hz' : 'tones'}
      </div>
      <div className="signal flex items-center gap-2">
        <AudioWaveform size={17} />
        {hasModulation(mix) ? 'Modulation' : live.length > 1 ? 'Mix' : 'Sine wave'}
      </div>
      {error && (
        <div role="alert">
          {window.isSecureContext
            ? 'Could not start the preview.'
            : 'Preview requires localhost or HTTPS.'}
        </div>
      )}
      <div className="transport flex items-center">
        <button
          className="play grid place-items-center"
          aria-label={playing ? 'Pause' : 'Play'}
          disabled={loading || !live.length}
          onClick={playing ? pause : play}
        >
          {playing ? (
            <Pause size={21} fill="currentColor" />
          ) : (
            <Play className="ml-1" size={22} fill="currentColor" />
          )}
        </button>
        <button
          className="repeat"
          aria-label="Repeat"
          aria-pressed={repeat}
          title={repeat ? 'Disable repeat' : 'Enable repeat'}
          onClick={() => setRepeat(!repeat)}
        >
          <Repeat2 size={21} />
        </button>
        <div className="progress flex items-center">
          <time>{clock(position)}</time>
          <input
            type="range"
            min="0"
            max={seconds}
            step="0.01"
            value={position}
            disabled={!!mix.fx}
            aria-label="Playback position"
            aria-valuetext={clock(position)}
            style={track(position / seconds)}
            onChange={(event) => {
              const next = Math.min(+event.target.value, seconds - 0.01)
              setPosition(next)
              node.current?.port.postMessage({ mix, seconds, seek: next })
            }}
          />
          <time>{clock(seconds)}</time>
        </div>
        <div className="volume flex items-center">
          <button
            aria-label={muted || !volume ? 'Unmute' : 'Mute'}
            onClick={() => {
              if (!volume) {
                setVolume(35)
                setMuted(false)
              } else setMuted(!muted)
            }}
          >
            {muted || !volume ? <VolumeX size={20} /> : <Volume2 size={20} />}
          </button>
          <input
            type="range"
            aria-label="Preview volume"
            aria-valuetext={(muted ? 0 : volume) + '%'}
            min="0"
            max="100"
            value={muted ? 0 : volume}
            style={track(muted ? 0 : volume / 100)}
            onChange={(e) => {
              setVolume(+e.target.value)
              setMuted(false)
            }}
          />
        </div>
      </div>
    </section>
  )
}
