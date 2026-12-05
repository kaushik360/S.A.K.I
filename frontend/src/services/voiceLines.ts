/**
 * Short pre-recorded voice lines for the desktop app (no TTS, no server):
 * "Hey, put me down!" when you pick her up, "Oops!" when she trips, and so on.
 * The MP3s live in public/sounds/lines/ (copied from the "voice lines" folder).
 *
 * Played through Web Audio with an analyser, so getLevel() drives her
 * lip-sync the same way audioPlayer.ts does for spoken replies.
 */

export type LineName =
  | 'held-whoa' | 'held-hey-put-me-down' | 'held-put-me-down' | 'held-eek' | 'held-where-are-we-going' | 'held-careful'
  | 'dizzy' | 'goodbye' | 'trip' | 'wake' | 'dance' | 'error-backend' | 'error-short'

const BASE = '/sounds/lines/'
const VOLUME = 0.9

export class VoiceLines {
  private ctx: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private samples: Float32Array<ArrayBuffer> | null = null
  private buffers = new Map<LineName, Promise<AudioBuffer | null>>()
  private current: AudioBufferSourceNode | null = null

  /** Called with true when a line starts, false when it ends. */
  onPlaying: (playing: boolean) => void = () => {}

  private context() {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.analyser = this.ctx.createAnalyser()
      this.analyser.fftSize = 1024
      const gain = this.ctx.createGain()
      gain.gain.value = VOLUME
      this.analyser.connect(gain).connect(this.ctx.destination)
      this.samples = new Float32Array(this.analyser.fftSize)
    }
    return this.ctx
  }

  private load(name: LineName) {
    let p = this.buffers.get(name)
    if (!p) {
      const ctx = this.context()
      p = fetch(BASE + name + '.mp3')
        .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status}`))))
        .then(data => ctx.decodeAudioData(data))
        .catch((e) => { console.warn(`[voiceLines] ${name}:`, e); return null })
      this.buffers.set(name, p)
    }
    return p
  }

  /** Load every line now, so the first pickup plays without a delay. */
  preload(names: LineName[]) {
    for (const n of names) void this.load(n)
  }

  /** Play a line (stops the one playing, if any). */
  async play(name: LineName) {
    const buffer = await this.load(name)
    const ctx = this.context()
    if (!buffer || !this.analyser) return
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {})
    this.stop()
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.connect(this.analyser)
    src.onended = () => {
      if (this.current !== src) return
      this.current = null
      this.onPlaying(false)
    }
    this.current = src
    src.start()
    this.onPlaying(true)
  }

  stop() {
    const src = this.current
    if (!src) return
    this.current = null
    src.onended = null
    try { src.stop() } catch { /* already ended */ }
    this.onPlaying(false)
  }

  /** Loudness right now, 0..1 (same scale as audioPlayer.getLevel). */
  getLevel(): number {
    if (!this.current || !this.analyser || !this.samples) return 0
    this.analyser.getFloatTimeDomainData(this.samples)
    let sum = 0
    for (const v of this.samples) sum += v * v
    return Math.min(1, Math.sqrt(sum / this.samples.length) * 4)
  }
}
