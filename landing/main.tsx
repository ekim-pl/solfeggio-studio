import { version } from '../package.json'
import { useLayoutEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Check,
  Copy,
  Download,
  Moon,
  Sun,
  Waves,
} from 'lucide-react'
import '@fontsource-variable/manrope'
import '../web/styles.css'
import './landing.css'
import { Player } from '../web/Player'
import { Rosette } from '../web/Rosette'
import { frequencies } from '../settings'
import { audioMix, initialStudio } from '../presets'
import mixer from '../docs/images/mixer.png'

const repo = 'https://github.com/ekim-pl/solfeggio-studio'
const docs = repo + '/blob/main/docs/'
const commands = `git clone ${repo}.git
cd solfeggio-studio
docker compose up --build --detach --wait`

function Install() {
  const [status, setStatus] = useState('Copy')
  async function copy() {
    try {
      await navigator.clipboard.writeText(commands)
      setStatus('Copied')
    } catch {
      setStatus('Select and copy the commands below')
    }
    setTimeout(() => setStatus('Copy'), 3000)
  }
  return (
    <section className="install" id="install">
      <h2>Self-host the server edition</h2>
      <p>With Git and Docker Compose v2 installed, run these commands in your terminal.</p>
      <div className="terminal">
        <div className="row">
          Terminal
          <button onClick={copy} aria-live="polite">
            {status === 'Copied' ? <Check size={16} /> : <Copy size={16} />}
            {status}
          </button>
        </div>
        <pre>
          <code>{commands}</code>
        </pre>
      </div>
      <p>
        Once the container is healthy, open <a href="http://localhost:8080">localhost:8080</a>.
      </p>
      <a className="text-link" href={docs + 'deployment.md'}>
        Deployment guide <ArrowUpRight size={16} />
      </a>
    </section>
  )
}

function Landing() {
  // The target does not exist until React mounts the landing page.
  useLayoutEffect(() => {
    if (location.hash === '#banks') document.getElementById('banks')?.scrollIntoView()
  }, [])
  const [dark, setDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const [hz, setHz] = useState(528)
  const mix = useMemo(() => audioMix({ ...initialStudio, hz }), [hz])
  return (
    <div className="page landing" data-dark={dark}>
      <header>
        <div className="wrap row">
          <a className="brand inline" href="#top">
            <img src={import.meta.env.BASE_URL + 'mark.svg'} alt="" width="37" height="37" />
            Solfeggio
          </a>
          <nav className="actions inline">
            <a className="guide" href={docs + 'guide.md'}>
              User guide
            </a>
            <a className="inline" href={repo}>
              GitHub <ArrowUpRight size={16} />
            </a>
            <button
              className="theme grid place-items-center"
              aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun size={19} /> : <Moon size={19} />}
            </button>
          </nav>
        </div>
      </header>
      <main className="wrap">
        <section className="hero">
          <h1>
            Solfeggio <span>Studio</span>
          </h1>
          <p>
            Mix nine Solfeggio tones with Cosmic Octave tunings. Sequence beats, record keyboard loops and arrange songs in Composer. Work offline or connect an FM-1 running SOL-1.
          </p>
          <div className="cta inline">
            <a className="primary-link inline" href={import.meta.env.BASE_URL + 'app/'}>
              Launch Studio <ArrowRight size={17} />
            </a>
            <a className="secondary-link inline" href="#banks">
              Preset banks <ArrowDown size={17} />
            </a>
          </div>
        </section>
        <section aria-label="Interactive frequency preview">
          <Player mix={mix} seconds={30} />
          <div className="choices" role="group" aria-label="Choose a frequency">
            {frequencies.map((n, i) => (
              <button key={n} aria-pressed={n === hz} onClick={() => setHz(n)}>
                <Rosette index={i} />
                <span>
                  {n} <small>Hz</small>
                </span>
              </button>
            ))}
          </div>
          <p className="hint">Select a frequency and press Play. Start at a low volume.</p>
        </section>
        <section id="banks" className="banks" aria-labelledby="banks-title">
          <div>
            <h2 id="banks-title">Cosmic preset bank</h2>
            <p>
              Explore ten scenes, from Neptune 528 to Eclipse 963. In Studio, choose{' '}
              <strong>Presets → Import file</strong> to add the bank or try a single preset.
            </p>
            <p>On SOL-1, back up your bank first. Restoring replaces all 32 user slots.</p>
          </div>
          <div className="bank-files">
            {[
              ['Cosmic.bank.json', 'Studio bank', '10 presets · JSON'],
              ['Neptune-528.json', 'Neptune 528', '1 preset · JSON'],
              ['Cosmic.solbank', 'SOL-1 bank', '10 scenes · SOLBANK'],
            ].map(([file, title, detail]) => (
              <a key={file} href={import.meta.env.BASE_URL + 'banks/' + file} download={file}>
                <span>{title}<small>{detail}</small></span>
                <Download size={20} aria-hidden="true" />
              </a>
            ))}
          </div>
        </section>
        <section className="banks" aria-labelledby="composer-title">
          <div>
            <h2 id="composer-title">Composer {version}</h2>
            <p>Play over nine tones and six drum tracks at 120 BPM. In Studio, choose{' '}
              <strong>SOL-1 → Projects · SLP1 → Open Nine Six</strong>. For a three-drum beat, try Nine Solo.
              Both projects work offline.</p>
            <a className="text-link" href={docs + 'sol-1.md#composer-060'}>Composer guide <ArrowUpRight size={16} /></a>
          </div>
          <div className="bank-files">
            <a href={import.meta.env.BASE_URL + 'app/Nine-Six-120.slp'} download="Nine-Six-120.slp">
              <span>Nine Six<small>120 BPM · SLP1</small></span><Download size={20} aria-hidden="true" />
            </a>
            <a href={import.meta.env.BASE_URL + 'app/Nine-Solo-120.slp'} download="Nine-Solo-120.slp">
              <span>Nine Solo<small>120 BPM · SLP1</small></span><Download size={20} aria-hidden="true" />
            </a>
            <a href="https://github.com/ekim-pl/solfeggio-fm1/blob/v0.6.0/docs/validation.md#full-load-on-the-physical-fm-1">
              <span>FM-1 test report<small>Playback and DSP limits</small></span><ArrowUpRight size={20} aria-hidden="true" />
            </a>
          </div>
        </section>
        <section className="features">
          <div>
            <h2>Inside the studio</h2>
            <h3>
              <AudioLines />
              Mix up to nine tones
            </h3>
            <p>
              Set each channel’s level, compare it in Solo and save your mix as a portable JSON preset.
            </p>
            <h3>
              <Waves />
              Shape each tone’s pitch
            </h3>
            <p>
              Adjust depth and rate for individual frequencies. Reuse a seed to repeat the same pattern.
            </p>
            <h3>
              <Download />
              Export a loop
            </h3>
            <p>
              Choose 10 seconds to 5 minutes of mono or stereo audio at 48 kHz. Download a compact MP3 or a lossless
              WAV for editing.
            </p>
            <a className="text-link" href={docs + 'guide.md'}>
              Read the user guide <ArrowUpRight size={16} />
            </a>
          </div>
          <img
            src={mixer}
            loading="lazy"
            width="1280"
            height="1172"
            alt="Studio mixer with per-tone levels and custom pitch modulation"
          />
        </section>
        <section className="instruments" aria-label="Project tools">
          <article>
            <h2>Arrange a soundscape</h2>
            <p>Layer cabin ambience, automate a mix and build a rhythm. Open the example project
              in Studio to hear the sequence and render a WAV without any hardware.</p>
            <a className="text-link" href={docs + 'sol-1.md'}>Explore the project editor <ArrowUpRight size={16} /></a>
          </article>
          <article>
            <h2>Listen on the FM-1</h2>
            <p>Send your scene over USB MIDI. Pair headphones on the instrument, then use
              Studio Link to check whether SOL-1 is playing locally or over Bluetooth.</p>
            <p><a className="text-link" href={docs + 'sol-1.md#check-the-fm-1-audio-output'}>Check the audio output <ArrowUpRight size={16} /></a></p>
            <a className="text-link" href="https://ekim-pl.github.io/solfeggio-fm1/">Discover SOL-1 <ArrowUpRight size={16} /></a>
          </article>
        </section>
        <Install />
      </main>
      <footer className="wrap row">
        <span>Studio v{version}</span>
        <a href={repo + '/blob/main/LICENSE'}>MIT License</a>
        <a href={docs + 'api.md'}>API reference ↗</a>
      </footer>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<Landing />)
