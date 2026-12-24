import { useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Bookmark, Download, Save, Trash2, Upload, X } from 'lucide-react'
import { makePreset, presetSchema, type Preset, type Studio } from '../presets'

const prefix = 'solfeggio:preset:v1:'
const keyOf = (name: string) => prefix + name.trim().toLocaleLowerCase('en-US')

function downloadPreset(preset: Preset) {
  const blob = new Blob([JSON.stringify(preset, null, 2)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = preset.name.replace(/[^\p{L}\p{N} _-]/gu, '_') + '.json'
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

  async function importPreset(source: File) {
    try {
      if (source.size > 32768) throw Error()
      const preset = presetSchema.parse(JSON.parse(await source.text()))
      commit({ kind: 'import', preset })
    } catch {
      setNotice('')
      setError('Invalid preset. Choose a JSON file exported from Solfeggio.')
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
            Presets are saved in this browser. Export a JSON file to move them to another device.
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
                  accept=".json,application/json"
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
                  Import JSON
                </button>
              </div>
              {notice && <p role="status">{notice}</p>}
              {list.length === 0 && <p>Your saved presets will appear here.</p>}
              {list.map((preset) => {
                const { solo, hz, selected, seconds } = preset.settings
                return (
                  <div key={preset.name} className="preset-row">
                    <div>
                      <strong>{preset.name}</strong>
                      <small>
                        {solo ? 'Solo · ' + hz + ' Hz' : 'Mix · ' + selected.join(', ') + ' Hz'} ·{' '}
                        {seconds} s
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
