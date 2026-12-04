import { useCallback, useEffect, useRef, useState } from 'react'

/** Longest side of a frame sent to SAKI. Small = fast upload and cheap to look at. */
const FRAME_MAX_SIDE = 768
const JPEG_QUALITY = 0.8

export type CameraState = 'off' | 'starting' | 'on' | 'error'

export interface Camera {
  state: CameraState
  error: string | null
  /** The live video stream (for the preview), or null when off. */
  stream: MediaStream | null
  supported: boolean
  start: () => Promise<void>
  stop: () => void
  /** Grab the current frame as base64 JPEG (no "data:" prefix), or null if the camera is off. */
  capture: (maxSide?: number) => string | null
  /** A tiny grayscale copy of the current frame (for spotting changes), or null. */
  sample: () => Uint8ClampedArray | null
}

// Size of the thumbnail used to spot changes (32x24 = 768 pixels: very cheap).
const SAMPLE_W = 32
const SAMPLE_H = 24

/**
 * The webcam, OFF until the user turns it on (the browser also asks once).
 *
 * The frame is taken at the moment a message is sent, from the live
 * stream, so it is always fresh. Frames only ever go to SAKI's own
 * backend on this computer; nothing is stored.
 */
export function useCamera(): Camera {
  const [state, setState] = useState<CameraState>('off')
  const [error, setError] = useState<string | null>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  // A hidden <video> that keeps playing the stream, so a frame can be grabbed
  // even when the preview isn't on screen.
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const supported = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop())   // turns the camera light off
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setStream(null)
    setState('off')
  }, [])

  const start = useCallback(async () => {
    if (!supported || streamRef.current) return
    setState('starting')
    setError(null)
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: false,
      })
      streamRef.current = media
      if (!videoRef.current) {
        const video = document.createElement('video')
        video.muted = true
        video.playsInline = true
        videoRef.current = video
      }
      videoRef.current.srcObject = media
      await videoRef.current.play()
      // If the camera is unplugged or taken by another app, switch off cleanly.
      media.getVideoTracks()[0]?.addEventListener('ended', stop)
      setStream(media)
      setState('on')
    } catch (e) {
      streamRef.current?.getTracks().forEach(t => t.stop())
      streamRef.current = null
      const name = e instanceof DOMException ? e.name : ''
      setError(
        name === 'NotAllowedError' ? 'Camera permission was denied. Allow it in the browser’s site settings.'
        : name === 'NotFoundError' ? 'No camera found.'
        : name === 'NotReadableError' ? 'The camera is being used by another app.'
        : 'Couldn’t start the camera.')
      setState('error')
    }
  }, [supported, stop])

  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null)

  const sample = useCallback((): Uint8ClampedArray | null => {
    const video = videoRef.current
    if (!streamRef.current || !video || !video.videoWidth) return null
    const canvas = sampleCanvasRef.current ?? (sampleCanvasRef.current = document.createElement('canvas'))
    canvas.width = SAMPLE_W
    canvas.height = SAMPLE_H
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(video, 0, 0, SAMPLE_W, SAMPLE_H)
    const rgba = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data
    const gray = new Uint8ClampedArray(SAMPLE_W * SAMPLE_H)
    for (let i = 0; i < gray.length; i++) {
      gray[i] = (rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114)
    }
    return gray
  }, [])

  const capture = useCallback((maxSide: number = FRAME_MAX_SIDE): string | null => {
    const video = videoRef.current
    if (!streamRef.current || !video || !video.videoWidth) return null
    const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight))
    const w = Math.round(video.videoWidth * scale)
    const h = Math.round(video.videoHeight * scale)
    const canvas = canvasRef.current ?? (canvasRef.current = document.createElement('canvas'))
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(video, 0, 0, w, h)
    return canvas.toDataURL('image/jpeg', JPEG_QUALITY).split(',')[1] ?? null
  }, [])

  // Turn the camera off when the page goes away.
  useEffect(() => stop, [stop])

  return { state, error, stream, supported, start, stop, capture, sample }
}
