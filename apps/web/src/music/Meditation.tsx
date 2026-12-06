import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { seatById } from '@guildhouse/shared'
import { useGame } from '../game'
import { standUp } from '../net/net'
import { Icon } from '../ui/icons'
import { loadApi } from './Jukebox'

// The guided session that plays in the Meditation Grove.
const VIDEO_ID = 'inpok4MKVLM'
const TITLE = '5-Minute Meditation'
const PLAYING = 1
const BUFFERING = 3
const ENDED = 0

interface Guide {
  loadVideoById(o: { videoId: string; startSeconds: number }): void
  playVideo(): void
  pauseVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  getPlayerState(): number
  getCurrentTime(): number
  getDuration(): number
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

// Sitting down on one of the grove's cushions starts the guided meditation, for you alone. Standing up
// pauses it and sitting back down carries on; walking out of the grove stops it, so the next visit begins
// from the start. The jukebox is silenced for you while you are in here.
export function Meditation() {
  const inside = useGame((s) => s.zone === 'meditation')
  const seated = useGame((s) => !!s.seat && seatById(s.seat)?.zone === 'meditation')
  const holder = useRef<HTMLDivElement>(null)
  const guide = useRef<Guide | null>(null)
  const [ready, setReady] = useState(false)
  const [state, setState] = useState(-1)
  const [paused, setPaused] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [time, setTime] = useState({ at: 0, of: 0 })
  // Mini: a small pill under the room banner. Focus: the grove takes the screen and the HUD steps back.
  const [focus, setFocus] = useState(false)
  // Whether the guide has begun on this visit to the grove.
  const [started, setStarted] = useState(false)

  // The player is built on the first visit and kept, so later visits start instantly.
  useEffect(() => {
    if (!inside || guide.current) return
    let cancelled = false
    void loadApi().then(() => {
      if (cancelled || guide.current || !holder.current) return
      const el = document.createElement('div')
      holder.current.appendChild(el)
      guide.current = new window.YT!.Player(el, {
        width: '100%',
        height: '100%',
        playerVars: { autoplay: 0, controls: 0, disablekb: 1, playsinline: 1, rel: 0, modestbranding: 1 },
        events: {
          onReady: () => setReady(true),
          onStateChange: (e: { data: number }) => setState(e.data),
        },
      }) as unknown as Guide
    })
    return () => {
      cancelled = true
    }
  }, [inside])

  // Leaving the grove stops the guide and forgets where it was, so the next visit starts afresh.
  useEffect(() => {
    if (inside) return
    guide.current?.pauseVideo()
    setStarted(false)
    setFocus(false)
    setPaused(false)
    setBlocked(false)
    setTime({ at: 0, of: 0 })
  }, [inside])

  // Sit: begin (or carry on). Stand: pause where it is.
  useEffect(() => {
    if (!ready || !inside) return
    const g = guide.current!
    if (!seated) {
      if (started) {
        g.pauseVideo()
        setPaused(true)
      }
      return
    }
    setPaused(false)
    setBlocked(false)
    if (started) g.playVideo()
    else {
      g.loadVideoById({ videoId: VIDEO_ID, startSeconds: 0 })
      setStarted(true)
    }
    // Browsers can refuse to start sound without a tap; if it has not begun shortly, ask for one.
    const check = setTimeout(() => {
      const s = g.getPlayerState()
      if (s !== PLAYING && s !== BUFFERING) setBlocked(true)
    }, 3500)
    return () => clearTimeout(check)
    // `started` is left out on purpose: flipping it on the first sit must not run this again.
  }, [ready, inside, seated])

  useEffect(() => {
    if (state === PLAYING) setBlocked(false)
  }, [state])

  useEffect(() => {
    if (!ready || !inside) return
    const t = setInterval(() => setTime({ at: guide.current!.getCurrentTime() || 0, of: guide.current!.getDuration() || 0 }), 1000)
    return () => clearInterval(t)
  }, [ready, inside])

  const toggle = () => {
    const g = guide.current
    if (!g) return
    if (state === ENDED) {
      g.seekTo(0, true)
      g.playVideo()
      setPaused(false)
    } else if (paused) {
      g.playVideo()
      setPaused(false)
    } else {
      g.pauseVideo()
      setPaused(true)
    }
    setBlocked(false)
  }
  const restart = () => {
    guide.current?.seekTo(0, true)
    guide.current?.playVideo()
    setPaused(false)
    setBlocked(false)
  }

  // Escape steps back out of focus mode.
  useEffect(() => {
    if (!focus) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFocus(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focus])

  const ended = state === ENDED
  const idle = paused || blocked || ended
  const progress = ended ? 1 : time.of ? Math.min(1, time.at / time.of) : 0
  const waiting = !started && !seated
  const status = waiting
    ? focus
      ? 'Sit on one of the cushions to begin'
      : 'Sit to begin'
    : ended
      ? 'Session complete'
      : blocked
        ? 'Tap play to begin'
        : !ready
          ? 'Preparing…'
          : !seated && paused
            ? focus
              ? 'Paused · sit back down to carry on'
              : 'Paused'
            : null
  const stop = (fn: () => void) => (e: MouseEvent) => {
    e.stopPropagation()
    fn()
  }

  return (
    // Hidden rather than unmounted outside the grove, so the player is kept between visits.
    // Both modes share one tree so the video is never re-parented (which would reload it).
    <div className={`meditation ${focus ? 'focus' : 'mini'} ${!waiting && seated && !idle ? 'playing' : ''}`} hidden={!inside}>
      <div className="meditation-scrim" onClick={() => setFocus(false)} />
      <div
        className="meditation-card"
        role={focus ? 'dialog' : 'button'}
        aria-label={focus ? TITLE : `Open ${TITLE}`}
        tabIndex={focus ? -1 : 0}
        onClick={() => !focus && setFocus(true)}
        onKeyDown={(e) => !focus && (e.key === 'Enter' || e.key === ' ') && setFocus(true)}
      >
        <div className="meditation-ring" style={{ '--p': progress } as CSSProperties}>
          <div className="meditation-video" ref={holder} />
          {/* In the small pill the video is hidden; a light breathes in its place while the guide plays. */}
          <span className="meditation-breath" aria-hidden="true" />
        </div>
        <div className="meditation-text">
          <b>{focus ? TITLE : 'Meditation'}</b>
          {/* The pill stays quiet while the guide plays: the ring shows how far along it is, and the
              time is in the full player. It only speaks up when there is something to do. */}
          {(status || focus) && <span>{status ?? `${clock(time.at)}${time.of ? ` / ${clock(time.of)}` : ''} · just for you`}</span>}
        </div>
        <div className="meditation-bar" aria-hidden="true">
          <i style={{ width: `${progress * 100}%` }} />
        </div>
        <div className="meditation-controls">
          {/* Nothing to play or restart until you have sat down once. */}
          {!waiting && (
            <>
              <button className="icon-btn meditation-restart" aria-label="Start again" title="Start again" onClick={stop(restart)}>
                <Icon.restart />
              </button>
              <button className={`icon-btn meditation-play ${idle ? 'on' : ''}`} aria-label={idle ? 'Play' : 'Pause'} title={idle ? 'Play' : 'Pause'} onClick={stop(blocked ? restart : toggle)}>
                {idle ? <Icon.play /> : <Icon.pause />}
              </button>
            </>
          )}
          {/* Standing up pauses the guide; it sits here so sitting, pausing and standing are all in one place. */}
          {seated && (
            <button className="meditation-stand" aria-label="Stand up" title="Stand up · pauses the meditation" onClick={stop(standUp)}>
              <Icon.up />
              <span>Stand up</span>
            </button>
          )}
          <button className="icon-btn meditation-shrink" aria-label="Minimize" title="Minimize" onClick={stop(() => setFocus(false))}>
            <Icon.shrink />
          </button>
        </div>
      </div>
    </div>
  )
}
