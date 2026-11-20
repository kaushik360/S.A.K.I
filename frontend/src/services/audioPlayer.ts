/**
 * Plays SAKI's spoken reply in the browser.
 *
 * The server sends a reply's audio as several short MP3 pieces (so SAKI can
 * start talking before the whole reply is converted). This class plays
 * them one after another, without gaps or overlaps, and reports whether
 * SAKI is "speaking" (the avatar will use this for lip-sync later).
 *
 * Every reply has a reply_id. Pieces from an older reply (e.g. one you
 * interrupted by sending a new message) are ignored.
 */
export class AudioQueue {
  private queue: string[] = []                 // object URLs waiting to play
  private current: HTMLAudioElement | null = null
  private replyId: number | null = null
  private serverDone = true                    // audio_end received for replyId?
  private speaking = false

  // Loudness meter (Web Audio API) so the avatar can move with the voice.
  private ctx: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private samples: Float32Array<ArrayBuffer> | null = null

  constructor(
    private onSpeakingChange: (speaking: boolean) => void,
    private onBlocked: () => void,             // browser refused to autoplay
  ) {}

  /** A new reply arrived: forget any previous audio and wait for this one. */
  begin(replyId: number) {
    this.stop()
    this.replyId = replyId
    this.serverDone = false
  }

  /** One base64 MP3 piece arrived from the server. */
  push(replyId: number, base64: string, mime: string) {
    if (replyId !== this.replyId) return
    // base64 text -> raw bytes -> Blob -> a temporary URL an <audio> can play
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0))
    this.queue.push(URL.createObjectURL(new Blob([bytes], { type: mime })))
    if (!this.current) this.playNext()
  }

  /** The server says there are no more pieces for this reply. */
  end(replyId: number) {
    if (replyId !== this.replyId) return
    this.serverDone = true
    if (!this.current && this.queue.length === 0) this.setSpeaking(false)
  }

  /** Stop talking immediately and throw away anything queued. */
  stop() {
    if (this.current) {
      this.current.pause()
      URL.revokeObjectURL(this.current.src)
      this.current = null
    }
    this.queue.forEach(url => URL.revokeObjectURL(url))  // free the memory
    this.queue = []
    this.replyId = null
    this.serverDone = true
    this.setSpeaking(false)
  }

  private playNext() {
    const url = this.queue.shift()
    if (!url) {
      this.current = null
      // Between pieces we may be waiting for the next one from the server:
      // only stop "speaking" once the server has said it's finished.
      if (this.serverDone) this.setSpeaking(false)
      return
    }

    const audio = new Audio(url)
    this.connectMeter(audio)
    this.current = audio
    this.setSpeaking(true)

    const next = () => {
      if (this.current !== audio) return       // stop() was called meanwhile
      URL.revokeObjectURL(url)
      this.playNext()
    }
    audio.onended = next
    audio.onerror = next
    audio.play().catch(err => {
      if (err?.name === 'NotAllowedError') {
        this.stop()
        this.onBlocked()
      } else {
        next()
      }
    })
  }

  /**
   * How loud SAKI's voice is right now: 0 (silent) .. 1 (very loud).
   * Cheap enough to call every animation frame.
   */
  getLevel(): number {
    if (!this.current || !this.analyser || !this.samples) return 0
    this.analyser.getFloatTimeDomainData(this.samples)
    let sum = 0
    for (const s of this.samples) sum += s * s
    const rms = Math.sqrt(sum / this.samples.length)  // speech is typically ~0.05-0.25
    return Math.min(1, rms * 4)
  }

  /**
   * Route an <audio> element through an analyser so getLevel() can measure it:
   *   <audio> -> analyser -> speakers
   * Measuring is optional. Once an element is routed through the AudioContext,
   * it is only audible while that context runs, so we only route when the
   * context is already running; otherwise the element plays directly
   * (sound works, the level just reads 0).
   */
  private connectMeter(audio: HTMLAudioElement) {
    try {
      this.unlock()
      if (this.ctx?.state !== 'running') return   // play directly this time
      this.ctx.createMediaElementSource(audio).connect(this.analyser!)
    } catch {
      // No Web Audio support: play without measuring.
    }
  }

  /**
   * Create/start the loudness meter. Call this from a click or key press:
   * browsers only let audio start immediately inside a user gesture. A
   * context first created when audio arrives would start "suspended", and
   * the first piece of every reply would play unmeasured (no nodding).
   */
  unlock() {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext()
        this.analyser = this.ctx.createAnalyser()
        this.analyser.fftSize = 1024
        this.analyser.connect(this.ctx.destination)
        this.samples = new Float32Array(this.analyser.fftSize)
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {})
    } catch {
      // No Web Audio support
    }
  }

  private setSpeaking(value: boolean) {
    if (this.speaking === value) return
    this.speaking = value
    this.onSpeakingChange(value)
  }
}
