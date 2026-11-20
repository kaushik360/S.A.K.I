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

  private setSpeaking(value: boolean) {
    if (this.speaking === value) return
    this.speaking = value
    this.onSpeakingChange(value)
  }
}
