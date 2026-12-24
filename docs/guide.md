# User guide

[Back to Solfeggio Studio](../README.md)

## Preview and mix

Press **Play** to start audio. Pause and resume, drag the timeline to seek, or use **Repeat** to switch between continuous playback and one pass. Changing the loop length resets playback to the beginning. Repeat controls the preview only. A download contains one loop of the selected duration.

**Solo** plays one tone at the full channel setting. Choose **Mix** to combine tones. The first time you enter Mix, the current solo tone starts at 100%. New channels start at 70%. Select a tile again to remove that channel. At least one tile stays selected. Set its level to zero to mute it. Switching to Solo preserves your mix.

The volume control beside the speaker only changes the preview. The sliders under **Channel levels** also change the exported file. If their total exceeds 600%, the mixer scales all channels down proportionally to leave headroom.

The animated wave illustrates playback. Use the numerical controls for exact frequencies.

## Set pitch modulation

![Mix mode with custom pitch settings for 528 Hz and fixed pitch for 285 Hz](images/mixer.png)

Select **Shared** and turn on the switch. Choose a frequency tab or the wave button next to a channel to edit that tone instead. The switch always applies to the selected tab.

| Control | Effect |
| --- | --- |
| Depth | Sets the maximum deviation above and below the base frequency. At 528 Hz, ±0.5 Hz gives a range of 527.5–528.5 Hz. |
| Change rate | Sets the approximate time between target offsets. Very slow uses 5 s, Slow 2 s, Medium 1 s and Fast 0.5 s. Short loops use at least four targets. |
| Seed | Selects a repeatable pattern from 1 to 9999. The shuffle button picks a different number. |

The first edit on a frequency tab gives that tone its own copy of the controls. A dot marks the override. Changes on **Shared** then leave that tone alone. Choose **Use shared settings** to remove its override. Disabling modulation retains the slider setting for later.

For a fixed tone alongside a changing one, turn off Shared, choose the second tone's tab and turn it on there. Changing the level of one channel does not change the pattern of another. The loop length affects the pattern, so save the length with the seed.

## Save, restore and move presets

1. Open **Presets**, enter a name of up to 60 characters and choose **Save**.
2. Choose **Load** to restore an entry. A dot beside the displayed name indicates unsaved changes. Enter another name to save a copy. Names are case-insensitive. Replacing or deleting an entry requires confirmation.
3. Use **Export JSON** beside a saved preset to back it up. On another browser or device, open **Presets → Import JSON** and choose the file. The app validates it before saving and loading it.

Presets include the mode, solo frequency, ordered mix channels, levels, shared and individual modulation settings, loop length, format and bitrate. Playback position, preview volume, repeat and theme are separate. A preset file contains settings only and has a 32 KiB import limit.

Presets live in browser storage for the current origin. Different protocols, hosts, ports and browser profiles have separate lists. For example, `localhost:8080` and `127.0.0.1:8080` do not share a list. A container restart leaves browser storage intact. Clearing site data removes local presets.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Preview cannot start | Use a browser with AudioWorklet support. Open localhost or an HTTPS address and press Play. Plain HTTP over a LAN address can block AudioWorklet. |
| Play and Download are disabled | Raise at least one active channel above zero. |
| The preview is silent but the file plays | Check the speaker mute button, preview volume, tab audio and device output. |
| A repeated MP3 has a gap | Try WAV or a player that honors MP3 encoder delay and padding. |
| The server is busy | Wait a few seconds. Each server process can run two encoders at a time. |
| A preset is missing | Return to the original browser and address, or import a JSON backup. |

## Motion modes and the FM-1

Enable Stereo effects in the full app. Classic retains the earlier level
modulation. Drone holds pitch and pan steady, preserving the pitch dials.
Evolve moves level and pan on a repeating curve. Random uses independent
targets for each tone. Set the shared Seed or an individual Seed under Pitch
modulation to reproduce the movement, even with pitch modulation turned off.

Motion sets the amount and Speed changes the time between targets. Choosing
Evolve or Random from zero motion sets it to 45. You can then turn it down to
zero. A hard-left or hard-right tone stays pinned, so center it to hear travel.
Save a JSON preset to keep these settings. With Link enabled, both directions
carry the profile. Use matching firmware and Studio versions for new modes.
On the FM-1 use ARP and K1 to change mode. Studio remains optional.

Each Studio instance keeps its own unsaved edit. If another editor or the panel
changes the scene first, Live Sync stops on a conflicting write. Save your mix
locally, reconnect, then read the current scene or explicitly send your version.
