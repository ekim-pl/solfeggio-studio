import { addPresets, deviceBank, devicePresets, studioBank } from '../bank'
import { label } from '../tuning'
import { useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Bookmark, Download, Save, Trash2, Upload, X } from 'lucide-react'
import { makePreset, presetSchema, type Preset, type Studio } from '../presets'

const prefix = 'solfeggio:preset:v1:'
const keyOf = (name: string) => prefix + name.trim().toLocaleLowerCase('en-US')

function downloadPreset(preset: Preset) {
  const blob = new Blob([JSON.stringify(preset, null, 2)], { type: 'application/json' })
  download(blob, preset.name.replace(/[^\p{L}\p{N} _-]/gu, '_') + '.json')
}

function download(blob: Blob, filename: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

type Action = { kind: 'delete' | 'save' | 'import'; preset: Preset }

export function Presets({
  settings,
  load,
}: {
  settings: Studio
  load: (settings: Studio) => void
}) {
  const [open, setOpen] = useState(false)
  const [list, setList] = useState<Preset[]>([])
  const [current, setCurrent] = useState<Preset>()
  const [name, setName] = useState('')
  const [confirm, setConfirm] = useState<Action>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [picked, pick] = useState<string[]>([])
  const bank = picked.length ? list.filter((p) => picked.includes(p.name)) : list
  const file = useRef<HTMLInputElement>(null)
  const dirty =
    current &&
    JSON.stringify(current.settings) !== JSON.stringify(makePreset(current.name, settings).settings)

  function refresh() {
    try {
      const items: Preset[] = []
      let invalid = false
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(prefix)) continue
        try {
          const preset = presetSchema.parse(JSON.parse(localStorage.getItem(key) ?? ''))
          if (keyOf(preset.name) !== key) throw Error()
          items.push(preset)
        } catch {
          invalid = true
        }
      }
      pick([])
      setList(items.sort((a, b) => a.name.localeCompare(b.name, 'en')))
      if (invalid) setError('Some saved presets could not be read.')
    } catch {
      setError('Browser storage is unavailable.')
    }
  }

  function apply(preset: Preset) {
    load(preset.settings)
    setCurrent(preset)
    setOpen(false)
  }
  function commit(action: Action, confirmed = false) {
    const { preset, kind } = action
    const key = keyOf(preset.name)
    setNotice('')
    setError('')
    try {
      if (!confirmed && (kind === 'delete' || localStorage.getItem(key) !== null)) {
        setConfirm(action)
        return
      }
      if (kind === 'delete') {
        localStorage.removeItem(key)
        if (current && keyOf(current.name) === key) {
          setCurrent(undefined)
          setName('')
        }
        setNotice('Deleted preset “' + preset.name + '”.')
      } else {
        localStorage.setItem(key, JSON.stringify(preset))
        setCurrent(preset)
        setName(preset.name)
        setNotice('Saved preset “' + preset.name + '”.')
        if (kind === 'import') apply(preset)
      }
      setConfirm(undefined)
      refresh()
    } catch {
      setError('Could not update presets. Check browser storage permissions and available space.')
    }
  }

  function exportBank(device: boolean) {
    setError('')
    try {
      if (device) {
        const bytes = deviceBank(bank)
        download(new Blob([bytes]), 'SOL-1.solbank')
      } else {
        const data = studioBank.parse({ type: 'Solfeggio Studio bank', version: 1, presets: bank })
        download(new Blob([JSON.stringify(data)], { type: 'application/json' }), 'Studio.bank.json')
      }
    } catch {
      setError('Choose up to 32 presets for SOL-1 or 512 for Studio.')
    }
  }

  async function importPreset(source: File) {
    setNotice('')
    setError('')
    let items: Preset[]
    try {
      if (source.size > 4 * 1024 * 1024) throw Error()
      if (source.name.toLowerCase().endsWith('.solbank')) {
        items = devicePresets(new Uint8Array(await source.arrayBuffer()))
      } else {
        const data = JSON.parse(await source.text())
        const single = presetSchema.safeParse(data)
        if (single.success) {
          commit({ kind: 'import', preset: single.data })
          return
        }
        items = studioBank.parse(data).presets
      }
    } catch {
      setError('Invalid file. Choose a Studio preset, Studio bank JSON or SOL-1 .solbank file.')
      return
    }
    try {
      const renamed = addPresets(localStorage, items, keyOf)
      refresh()
      setNotice(
        items.length
          ? 'Imported ' + items.length + ' presets. Renamed ' + renamed + ' to avoid duplicates.'
          : 'The bank is empty.',
      )
    } catch {
      setError('Could not save this bank. Check browser storage and available space.')
    }
  }
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setError('')
          setNotice('')
          setConfirm(undefined)
          setName(current?.name ?? '')
          refresh()
        }
        setOpen(next)
      }}
    >
      <Dialog.Trigger
        className="preset-trigger"
        aria-label="Presets"
        title={current?.name ?? 'Presets'}
      >
        <Bookmark size={17} />
        <span>{current?.name ?? 'Presets'}</span>
        {dirty && <i aria-label="Unsaved changes" />}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog presets">
          <Dialog.Title>Presets</Dialog.Title>
          <Dialog.Close className="close" aria-label="Close">
            <X size={20} />
          </Dialog.Close>
          <Dialog.Description>
            Save presets here or import a preset, a Studio bank (.json) or an FM-1 bank (.solbank).
          </Dialog.Description>
          {confirm ? (
            <div className="confirm">
              <h3>
                {confirm.kind === 'delete' ? 'Delete' : 'Overwrite'} preset “{confirm.preset.name}”?
              </h3>
              <div className="flex gap-2">
                <button type="button" onClick={() => setConfirm(undefined)}>
                  Cancel
                </button>
                <button className="primary" onClick={() => commit(confirm, true)}>
                  {confirm.kind === 'delete' ? 'Delete' : 'Overwrite'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (name.trim()) commit({ kind: 'save', preset: makePreset(name, settings) })
                }}
              >
                <label htmlFor="preset-name">Preset name</label>
                <div className="flex gap-2">
                  <input
                    id="preset-name"
                    placeholder="New preset"
                    required
                    maxLength={60}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value)
                      setNotice('')
                    }}
                  />
                  <button className="primary" disabled={!name.trim()}>
                    <Save size={16} />
                    Save
                  </button>
                </div>
              </form>
              <div className="section-head">
                <h3>My presets ({list.length})</h3>
                <input
                  ref={file}
                  type="file"
                  accept=".json,.solbank,application/json"
                  hidden
                  aria-label="Preset file"
                  onChange={(e) => {
                    const source = e.target.files?.[0]
                    e.target.value = ''
                    if (source) void importPreset(source)
                  }}
                />
                <button onClick={() => file.current?.click()}>
                  <Upload size={15} />
                  Import file
                </button>
              </div>
              {list.length > 0 && (
                <div className="bank-tools">
                  <p>
                    Export {picked.length ? picked.length + ' selected' : 'all ' + list.length}{' '}
                    presets. Studio keeps names. SOL-1 stores up to 32 numbered scenes. Restoring a
                    device bank replaces every slot.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button disabled={bank.length > 512} onClick={() => exportBank(false)}>
                      Studio bank · JSON
                    </button>
                    <button disabled={bank.length > 32} onClick={() => exportBank(true)}>
                      SOL-1 · .solbank
                    </button>
                    {picked.length > 0 && <button onClick={() => pick([])}>Clear selection</button>}
                  </div>
                </div>
              )}
              {notice && <p role="status">{notice}</p>}
              {list.length === 0 && <p>Your saved presets will appear here.</p>}
              {list.map((preset) => {
                const { solo, hz, selected, seconds } = preset.settings
                return (
                  <div key={preset.name} className="preset-row">
                    <input
                      type="checkbox"
                      aria-label={'Include ' + preset.name}
                      checked={picked.includes(preset.name)}
                      onChange={(e) =>
                        pick(
                          e.target.checked
                            ? [...picked, preset.name]
                            : picked.filter((n) => n !== preset.name),
                        )
                      }
                    />
                    <div>
                      <strong>{preset.name}</strong>
                      <small>
                        {solo
                          ? 'Solo · ' + label(hz, preset.settings.tuning) + ' Hz'
                          : 'Mix · ' +
                            selected.map((n) => label(n, preset.settings.tuning)).join(', ') +
                            ' Hz'}{' '}
                        · {seconds} s
                      </small>
                    </div>
                    <button onClick={() => apply(preset)} aria-label={'Load ' + preset.name}>
                      Load
                    </button>
                    <button
                      onClick={() => downloadPreset(preset)}
                      aria-label={'Export JSON ' + preset.name}
                      title="Export JSON"
                    >
                      <Download size={16} />
                    </button>
                    <button
                      onClick={() => commit({ kind: 'delete', preset })}
                      aria-label={'Delete ' + preset.name}
                      title="Delete preset"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                )
              })}
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
