# Projects and SOL-1 Studio Link

[Launch Studio](https://ekim-pl.github.io/solfeggio-studio/app/) · [FM-1 player guide](https://github.com/ekim-pl/solfeggio-fm1/blob/main/docs/player.md) · [Studio overview](../README.md)

## Try a project without USB

1. Open **SOL-1** in the toolbar, expand **Projects · SLP1** and choose **Open example**. Leave the MIDI connection closed.
2. Start in **Mix**, then inspect **Automation** and **Drums**. Use **Arrangement** to capture the mix in a variant and recall it later. The project editor works separately from the main loop controls.
3. Choose **Render WAV** to hear the result. Name it and choose **Save locally** for browser storage. Download an **.slp** copy before clearing site data or moving to a different browser.

| File | What it preserves |
| --- | --- |
| JSON preset | Loop mixer, pitch controls and export settings |
| .slp | One project with its variants, automation, instruments and arrangement |
| .solbank | All 32 hardware user scene slots |
| WAV or MP3 | Rendered audio for playback or editing |

<a id="composer-053"></a>

## Composer 0.6.0

Open **SOL-1 · Composer → Projects · SLP1**. Start from the mixer or [download the 80 BPM example](../public/composer.slp). Use **Play mix** to start all tracks. Use headphones at a low initial volume. The main loop player is independent, so pause it first.

Choose **Open Nine Six** for the [120 BPM backing project](../public/Nine-Six-120.slp). On a physical FM-1 running SOL-1 0.6.0, nine fixed tones and six drum tracks played with four live notes for [30 minutes in Drone without effects](https://github.com/ekim-pl/solfeggio-fm1/blob/v0.6.0/docs/validation.md#full-load-on-the-physical-fm-1). The keyboard track is free for your solo.

Choose **Open Nine Solo** for the [three-drum version](../public/Nine-Solo-120.slp) with kick, snare and hi-hat. Both projects and the 80 BPM Composer demo work offline in the PWA.

- Tap a circle to enable a tone. One tone must remain enabled. Mute it to hear drums and keyboard alone. **M** mutes a track and **S** adds it to the solo group. Mute always wins. The sliders retain their values.
- Tap drum steps during playback. Select a lane name to change length, division, direction or swing. The four pages cover up to 64 steps per instrument. Increase length to reach disabled steps.
- Select **Live** to set keyboard scale, timbre, octave and envelope. Level controls the instrument voice. Sine has its own level. Play on the screen or type the letters printed on the keys with focus outside text fields and selectors.
- Use **Save locally** or **Download .slp** before changing projects or closing the dialog. **Render WAV** includes recorded keyboard loops and the arrangement. Unrecorded live playing is excluded. Playback starts from the first step. Cabin and Live automation are inactive in Composer.
- Switching between Composer and another mode clears mute, solo and the overlapping Live evolution state. Keep a separate copy before converting. Score projects require SOL-1 0.5.3 or newer. Legacy Composer projects upgrade in memory when opened if they have at most 512 session events. Longer takes remain in mixer mode. To send a saved file, read the FM-1 first, then open the file and send it to RAM. On the device select **HOME → COMPOSER → SEL**.

### Sequence tones and record chords

1. Enable a tone in the mixer. Choose it under **Sequence**, then toggle steps. Gate controls the sounding portion of each step. Continuous bypasses the pattern. Set 1–64 steps, rate, direction and individual levels. The four pages cover 16 steps each.
2. Select **Key loop** to set loop length. In manual mode use **Overdub** to start a pass. Press and release the desired notes and choose **Finish take**. Repeating the operation layers notes. Notes snap to the nearest sixteenth, eighth or quarter. Consecutive steps holding the same key are tied. A selected step also has a chord editor. **Undo take** restores the last note edit or pass.
3. Choose A–D to edit another pattern. Live switching in manual mode waits for a bar boundary. Tone sequences, chords, track mutes and drum triggers belong to a pattern. Drum kit, step locks, lane timing, tuning and mixer levels are shared. Each drum initially follows the original beat until first edited.
4. Stop, open **Arrangement**, set 1–16 parts and choose a pattern and 1–16 bars per part. Choose Stop or Loop at the end. Render length limits WAV output. Return to Manual for recording. Save as a new project to preserve your original copy.

## Exchange a project

Use a browser with Web MIDI and SysEx support on HTTPS or localhost. Stop playback on the instrument, enable **GLO**, connect and leave Live Sync off. Back up your local work first. Choose **Read project** to establish the current device revision. Edit the retrieved project and choose **Send project to RAM**. Check the result on the panel before saving to a project slot. A stale revision requires a fresh read. Keep a downloaded copy of your edits before reloading.

## Check the FM-1 audio output

The output snapshot is available with SOL-1 0.3.4-dev. It reports the instrument's last response. Refresh after changing a setting or switching speakers. Bluetooth pairs directly with the FM-1. Preview and exports in Studio continue to use your browser's audio settings.

1. Tap **GLO** on the FM-1 to enable Link. In Studio open **SOL-1 → Connect** and leave Live Sync off.
2. Under **FM-1 output** choose **Refresh status**. This sends one read-only USB MIDI request. The snapshot shows the audio route, playback, Bluetooth connection, auto-connect setting, Big Screen access and DASH permission. It never includes speaker names, addresses or pairing keys.
3. For Bluetooth setup, stop playback, lower MASTER and hold **GLO** for 0.6 seconds on the FM-1. Set the headphones or speaker to pairing mode. Turn **K2** right to scan, browse with **SELECT** and press **SEL** to pair. Turn **K3** left to use local audio or right for Bluetooth. A connected device can stay paired while the FM-1 plays locally. **K4** changes auto-connect. Press **SAVE** on the stopped FM-1 to keep that preference.
4. Refresh after changes. Studio never polls this status or changes the route. The control is disabled during transfers and Live Sync. Protocol v1 hides it. Older v2 firmware may ignore the optional output request. A timeout clears the previous snapshot and keeps the connection open for supported operations.

## Scenes and diagnostics

The full app works without hardware or MIDI. Space adds per-tone pan, motion,
noise, delay and reverb. The [four motion modes](guide.md#motion-modes-and-the-fm-1) require matching SOL-1 firmware for hardware transfer. Stereo presets use JSON v2. Live preview and the
export server use the same local WebAssembly renderer from solfeggio-core.
Changing a stereo mix restarts the preview. Seeking remains available for
the original v1 player. Session duration and fade are FM-1 transport settings.
They do not change the length of an exported loop. To refresh the module,
with access to the private Core sources, build it with `make -C ../solfeggio-core parity` then run
`node scripts/update-core.mjs` and `npm test`.

On HTTPS or localhost in a Web MIDI browser, connect one SOL-1 FM-1 by USB.
Press GLO on the FM-1 to enable Link. Choose SOL-1 → Connect to request SysEx
access. The handshake reads the device version without replacing your mix.

- Read from FM-1 replaces your current mix. Save your changes first. Send
  replaces the device's RAM scene. Save on the stopped FM-1 to keep it.
- With v2, read or send once to choose a starting mix, then optionally enable
  Live Sync. It continues when the dialog closes. Reopen SOL-1 to disconnect.
  A conflict stops sync. Save your edits, reconnect and choose the direction.
  In browsers with Web Locks, tabs in the same profile at the same origin
  queue their MIDI requests so only one waits for a reply at a time. This
  does not coordinate different origins, other applications or profiles.
  Use a single editor when Web Locks are unavailable.
  Turn Link off with GLO when finished. Older v1 devices allow manual base
  scene transfer only. Solo becomes a single active layer at 100%. Use JSON
  to retain preset names, disabled controls and local export settings.
- With Live Sync off, Backup bank downloads all 32 user slots to a .solbank
  file. Restore bank stages the complete bank with playback stopped. Within
  20 seconds use SEL then SAVE on the FM-1 to replace all slots, or HOME to
  cancel. The current RAM mix stays active. Load a restored slot with PRESET
  and SEL. Bank files exclude device preferences and Studio presets.
- Download diagnostics requests one read-only JSON report with Live Sync off.
  This optional v2 extension needs SOL-1 build 92F1CF3D or compatible firmware
  implementing solfeggio-core 16f6a16 INFO schema 1. Older devices can time out.
  Reports contain build and flash type, playback counters and USB statistics.
  No device serial, scene, bank or preference contents are included. A target
  report may come from an emulator. Label the test setup separately.
- Download session report saves one PLAY interval. Use build F55E9A03
  or a compatible build with the optional v2 RUN command (schema 1).
  Turn off Live Sync after the trial, keep Link enabled and download before
  the next PLAY. A snapshot taken during playback has `playing: true`.
  The JSON records active frames, block counts for layer and USB capture
  activity, per-effect peak times and error deltas. A recent scene request
  covers up to 172 blocks. This measures traffic, without identifying a client.
  Downloading either report is read-only. Neither requires sending a mix.

The landing page has no hardware panel. Run `npm test` then
`npm run test:link` with Playwright Chromium installed to exercise
both protocol versions, Live Sync, backup, restore and conflicting edits in two Studio instances with simulated ports.
