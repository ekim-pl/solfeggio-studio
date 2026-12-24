export const frequencies = [174, 285, 396, 417, 528, 639, 741, 852, 963] as const
export const durations = [10, 30, 60, 300] as const
export const bitrates = [128, 192, 320] as const
export const sampleRate = 48000
export const amplitude = 0.125
export type Format = 'mp3' | 'wav'
export function loopPath(hz: number, seconds: number, format: Format, bitrate: number) {
  return `/api/v1/loops/${hz}/${seconds}.${format}${format === 'mp3' ? '?kbps=' + bitrate : ''}`
}
