import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BOOKABLE_ZONES, QUIET_ZONES, roomById, seatById } from '@guildhouse/shared'
import { useGame } from '../game'
import { remotes, rooms, standUp, useNet } from '../net/net'
import { canShareScreen, levels, startVoice, toggleBlur, toggleCam, toggleMic, toggleScreen, useVoice } from '../voice/voice'
import { Chat } from './Chat'
import type { AvatarLook } from '../look'
import { Icon } from './icons'
import { Portrait } from './Portrait'

function Stream({ stream, video, muted }: { stream: MediaStream | null; video: boolean; muted?: boolean }) {
  const audio = useRef<HTMLAudioElement>(null)
  const vid = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (audio.current) audio.current.srcObject = stream
    if (vid.current) vid.current.srcObject = stream
  }, [stream, video])
  return (
    <>
      {!muted && <audio ref={audio} autoPlay />}
      {video && <video ref={vid} autoPlay playsInline muted />}
    </>
  )
}

const SPEAKING = 0.08

// A shared screen gets its own tile: no sound, no speaking ring, and shown whole instead of cropped.
function ScreenTile({ name, stream }: { name: string; stream: MediaStream }) {
  return (
    <div className="call-tile video screen">
      <Stream stream={stream} video muted />
      <div className="call-name">
        <Icon.screen />
        <span>{name}</span>
      </div>
    </div>
  )
}

function Tile({ id, name, look, stream, cam, mic, self, waiting }: { id: string; name: string; look?: AvatarLook; stream: MediaStream | null; cam: boolean; mic: boolean; self?: boolean; waiting?: boolean }) {
  const el = useRef<HTMLDivElement>(null)
  // The ring around a tile follows that person's voice, frame by frame, without re-rendering React.
  useEffect(() => {
    let raf = 0
    const tick = () => {
      const level = levels[id] ?? 0
      el.current?.classList.toggle('speaking', level > SPEAKING)
      el.current?.style.setProperty('--level', level.toFixed(2))
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [id])
  return (
    <div ref={el} className={`call-tile ${cam ? 'video' : ''}`}>
      <Stream stream={stream} video={cam} muted={self} />
      {/* With the camera off, their wizard stands in for them, the same picture as on their profile. */}
      {!cam && <div className={`call-initial ${look ? 'face' : ''}`}>{look ? <Portrait look={look} /> : name.slice(0, 1).toUpperCase()}</div>}
      <div className="call-name">
        <span>{name}</span>
        {waiting ? <i>connecting</i> : !mic && <Icon.micOff />}
      </div>
    </div>
  )
}

// The call folds to a pill (and opens as a card) on phones, and on any window too short for the full
// panel to stand between the minimap and the top of the screen.
const COMPACT_CALL = '(max-width: 720px), (max-height: 700px)'
function useCompactCall() {
  const [compact, setCompact] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(COMPACT_CALL).matches)
  useEffect(() => {
    const q = matchMedia(COMPACT_CALL)
    const on = () => setCompact(q.matches)
    q.addEventListener('change', on)
    return () => q.removeEventListener('change', on)
  }, [])
  return compact
}

const Btn = ({ label, on, danger, className = '', onClick, children }: { label: string; on?: boolean; danger?: boolean; className?: string; onClick: () => void; children: ReactNode }) => (
  <button className={`icon-btn ${on ? 'on' : ''} ${danger ? 'danger' : ''} ${className}`} aria-label={label} title={label} onClick={onClick}>
    {children}
  </button>
)

// The voice channel for the room you are seated in. Focus mode fills the screen with the call and the chat.
export function CallBar() {
  const seatId = useGame((s) => s.seat)
  const profile = useGame((s) => s.profile)
  const call = useNet((s) => s.call)
  const inCall = useNet((s) => s.inCall)
  const closed = useNet((s) => s.closed)
  const { mic, cam, micError, camError, local, peers, focus, blur, blurBusy, screen } = useVoice()
  useEffect(startVoice, [])
  // On a phone the call is a pill in the left column (with your mic and the way back up), and tapping it
  // opens a card built like the meditation player: who is here, the room, a line on how it is going, then
  // the buttons. The tiles stay mounted while it is a pill, hidden, so everyone can still be heard.
  const phone = useCompactCall()
  const [open, setOpen] = useState(false)
  const [more, setMore] = useState(false)
  useEffect(() => {
    setOpen(false)
    setMore(false)
  }, [seatId])
  useEffect(() => {
    if (!focus) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !(e.target instanceof HTMLInputElement) && useVoice.setState({ focus: false })
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [focus])

  const seat = seatById(seatId ?? '')
  if (!seat) return null
  const room = roomById(seat.zone).name
  // A quiet room has no call, only a way back up. The room's name is already on the banner. In the
  // grove the meditation player carries this button itself, next to its play and pause.
  if (QUIET_ZONES.includes(seat.zone))
    return seat.zone === 'meditation' ? null : (
      <button className="stand-pill" onClick={standUp}>
        <Icon.up />
        <span>Stand up</span>
      </button>
    )
  if (!inCall) return null
  const micLive = mic && !micError
  const compact = phone && !focus
  const card = compact && open
  const micBtn = (extra = '') => (
    <Btn label={micError ? `Microphone unavailable: ${micError}` : micLive ? 'Mute microphone' : 'Unmute microphone'} on={compact && micLive} danger={!compact && !micLive} className={`${compact && micError ? 'alert' : ''} ${extra}`} onClick={() => void toggleMic()}>
      {micLive ? <Icon.mic /> : <Icon.micOff />}
    </Btn>
  )
  const leaveBtn = (
    <Btn label="Leave call and stand up" danger onClick={standUp}>
      <Icon.leave />
    </Btn>
  )
  return (
    <div className={`call ${focus ? 'focus' : ''} ${compact ? (card ? 'phone-card' : 'phone-mini') : ''}`}>
      {compact && (
        <div className="call-pill">
          <button className="call-pill-open" aria-label={`Open the call in ${room}`} title="Open the call" onClick={() => setOpen(true)}>
            <Icon.phone />
            <span>Call</span>
            <b>· {call.length + 1}</b>
          </button>
          {micBtn()}
          {leaveBtn}
        </div>
      )}
      <div className="call-title">
        <b>{room}</b>
        <span>{call.length ? `${call.length + 1} in call` : 'Just you so far'}</span>
      </div>
      <div className="call-stage">
        <div className="call-tiles" data-count={call.length + 1}>
          {screen && <ScreenTile name="Your screen" stream={screen} />}
          {call.map((id) => peers[id]?.screen && <ScreenTile key={`${id}-screen`} name={`${remotes.get(id)?.name ?? 'Guest'}'s screen`} stream={peers[id].screenStream} />)}
          <Tile id="self" name={profile?.name ?? 'You'} look={profile?.look} stream={local} cam={cam} mic={micLive} self />
          {call.map((id) => {
            const p = peers[id]
            return <Tile key={id} id={id} name={remotes.get(id)?.name ?? 'Guest'} look={remotes.get(id)?.look} stream={p?.stream ?? null} cam={!!p?.cam} mic={p?.mic ?? true} waiting={!p?.connected} />
          })}
        </div>
        {focus && <Chat docked />}
      </div>
      {(micError || camError) && <div className="call-error">{[micError, camError].filter(Boolean).join(' · ')}</div>}
      {card && more && (
        <div className="call-more">
          <Btn label={blurBusy ? 'Preparing background blur' : blur ? 'Stop blurring my background' : 'Blur my background'} on={blur} onClick={() => void toggleBlur()}>
            <Icon.blur />
          </Btn>
          {canShareScreen && (
            <Btn label={screen ? 'Stop sharing my screen' : 'Share my screen'} on={!!screen} onClick={() => void toggleScreen()}>
              <Icon.screen />
            </Btn>
          )}
          {BOOKABLE_ZONES.includes(seat.zone) && (
            <Btn label={closed[seat.zone] ? 'Open the door' : 'Close the door: newcomers must knock'} on={!!closed[seat.zone]} onClick={() => (closed[seat.zone] ? rooms.openDoor() : rooms.closeDoor())}>
              <Icon.door />
            </Btn>
          )}
          <Btn label="Focus on the call" onClick={() => useVoice.setState({ focus: true })}>
            <Icon.expand />
          </Btn>
        </div>
      )}
      {card ? (
        // One gold button (your mic), one red (leave); the rarer controls wait behind the dots.
        <div className="call-actions">
          <Btn label={cam ? 'Turn camera off' : 'Turn camera on'} on={cam} onClick={() => void toggleCam()}>
            {cam ? <Icon.cam /> : <Icon.camOff />}
          </Btn>
          {micBtn('primary')}
          <Btn label={more ? 'Fewer controls' : 'More controls'} on={more} onClick={() => setMore(!more)}>
            <span className="call-dots" aria-hidden="true">
              ···
            </span>
          </Btn>
          <Btn label="Minimize" onClick={() => (setOpen(false), setMore(false))}>
            <Icon.shrink />
          </Btn>
          {leaveBtn}
        </div>
      ) : (
      <div className="call-actions">
        {micBtn()}
        <Btn label={cam ? 'Turn camera off' : 'Turn camera on'} on={cam} onClick={() => void toggleCam()}>
          {cam ? <Icon.cam /> : <Icon.camOff />}
        </Btn>
        <Btn label={blurBusy ? 'Preparing background blur' : blur ? 'Stop blurring my background' : 'Blur my background'} on={blur} onClick={() => void toggleBlur()}>
          <Icon.blur />
        </Btn>
        {canShareScreen && (
          <Btn label={screen ? 'Stop sharing my screen' : 'Share my screen'} on={!!screen} onClick={() => void toggleScreen()}>
            <Icon.screen />
          </Btn>
        )}
        {BOOKABLE_ZONES.includes(seat.zone) && (
          <Btn label={closed[seat.zone] ? 'Open the door' : 'Close the door: newcomers must knock'} on={!!closed[seat.zone]} onClick={() => (closed[seat.zone] ? rooms.openDoor() : rooms.closeDoor())}>
            <Icon.door />
          </Btn>
        )}
        <Btn label={focus ? 'Back to the office' : 'Focus on the call'} on={focus} onClick={() => useVoice.setState({ focus: !focus })}>
          {focus ? <Icon.shrink /> : <Icon.expand />}
        </Btn>
        <Btn label="Leave call" danger onClick={standUp}>
          <Icon.leave />
        </Btn>
      </div>
      )}
    </div>
  )
}
