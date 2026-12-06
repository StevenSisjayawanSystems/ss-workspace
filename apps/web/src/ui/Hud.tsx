import { useEffect, useRef, useState } from 'react'
import { BOOKABLE_ZONES, DOORS, GRID_H, GRID_W, QUIET_ZONES, ROOMS, roomById, zoneAt } from '@guildhouse/shared'
import { player, useGame } from '../game'
import { remotes, useNet } from '../net/net'
import { clockText, localHour, skyAt } from '../time'
import { useStats } from '../stats'
import { activeList, useTaskView } from '../tasksView'
import { Invites } from './Company'
import { Icon } from './icons'
import { Knock } from './Knock'
import { Alarm, Pomodoro } from './Pomodoro'
import { Profile } from './Profile'
import { Ring } from './Ring'
import { Roster } from './Roster'
import { usePhone } from './sheet'

// Doorways as small brass tabs between the rooms: wide across a wall between rooms above and below,
// tall across a wall between rooms side by side.
const DOOR_TABS = DOORS.map((d) => {
  const sideways = !!zoneAt(d.x - 1, d.z) && !!zoneAt(d.x + 1, d.z)
  const w = sideways ? 0.75 : 1.2
  const h = sideways ? 1.2 : 0.75
  return { key: `${d.x},${d.z}`, x: d.x - w / 2, y: d.z - h / 2, w, h }
})

// The map in the corner: the guildhouse as tiles in a gilded frame (public/ui/minimap-frame.png). Indoor rooms are parchment,
// gardens are moss, the room you are in is outlined in gold, and you are the cream ring.
function MiniMap() {
  const dot = useRef<SVGCircleElement>(null)
  const zone = useGame((s) => s.zone)
  const walkTo = useGame((s) => s.walkTo)
  const others = useRef(new Map<string, SVGCircleElement>())
  const ids = useNet((s) => s.ids)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      dot.current?.setAttribute('cx', String(player.x))
      dot.current?.setAttribute('cy', String(player.z))
      for (const [id, el] of others.current) {
        const r = remotes.get(id)
        if (!r) continue
        el.setAttribute('cx', String(r.x))
        el.setAttribute('cy', String(r.z))
      }
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <div className="minimap">
    <svg className="minimap-map" viewBox={`-0.5 -0.5 ${GRID_W} ${GRID_H}`} aria-label="Office map">
      {ROOMS.map((r) => (
        <rect
          key={r.id}
          className={`${r.id === zone ? 'here' : ''} ${r.outdoor ? 'outdoor' : ''}`}
          x={r.x0 - 0.5}
          y={r.z0 - 0.5}
          width={r.x1 - r.x0 + 1}
          height={r.z1 - r.z0 + 1}
          rx={0.7}
          onClick={() => walkTo((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2)}
        >
          <title>{r.name}</title>
        </rect>
      ))}
      {DOOR_TABS.map((d) => (
        <rect key={d.key} className="door" x={d.x} y={d.y} width={d.w} height={d.h} rx={0.12} />
      ))}
      {ids.map((id) => (
        <circle
          key={id}
          r={0.65}
          className="them"
          ref={(el) => {
            if (el) others.current.set(id, el)
            else others.current.delete(id)
          }}
        />
      ))}
      <circle ref={dot} r={1} className="me" />
    </svg>
    </div>
  )
}

// Local time, in the viewer's own zone, with a sun or moon to match the sky outside.
function Clock() {
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 5000)
    return () => clearInterval(t)
  }, [])
  const { time, zone } = clockText()
  return (
    <div className="clock" title="Your local time">
      {skyAt(localHour()).night > 0.5 ? <Icon.moon /> : <Icon.sun />}
      <span>{time}</span>
      <i>{zone}</i>
    </div>
  )
}

function NotesPill() {
  const count = useNet((s) => s.notes.length)
  const online = useNet((s) => s.status === 'online')
  if (!online) return null
  return (
    <div className="side-pills">
      <button className="notes-pill" title="Open the bulletin board" onClick={() => useGame.setState({ boardOpen: true })}>
        <Icon.pin />
        <span>Board</span>
        {count > 0 && <i>{count}</i>}
      </button>
    </div>
  )
}

// On a phone your tasks are one more pill in the left column, under the board; it opens the full list.
// (On wider screens the quest tracker rides above the chat instead.)
function TasksPill() {
  const phone = usePhone()
  const online = useNet((s) => s.status === 'online')
  const lists = useNet((s) => s.tasks.lists)
  const active = useTaskView((s) => s.active)
  const list = activeList(lists, active)
  if (!phone || !online || !list) return null
  const done = list.tasks.filter((t) => t.done).length
  return (
    <button className="tasks-pill" title="Open your tasks" onClick={() => useGame.setState({ tasksOpen: true })}>
      <Icon.tasks />
      <span>Tasks</span>
      <i>
        {done}/{list.tasks.length}
      </i>
    </button>
  )
}

export function Hud() {
  const zone = useGame((s) => s.zone)
  const room = roomById(zone)
  const status = useNet((s) => s.status)
  const count = useNet((s) => s.ids.length)
  const roster = useGame((s) => s.rosterOpen)
  const setRoster = useGame((s) => s.setRosterOpen)
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
  const toast = useStats((s) => s.toast)
  const closedBy = useNet((s) => s.closed[zone])

  return (
    <div className="hud">
      {BOOKABLE_ZONES.includes(zone) ? (
        // In a meeting room the banner doubles as the way to its schedule.
        <button className="banner framed clickable" key={zone} title="Open this room's schedule" onClick={() => useGame.setState({ scheduleOf: zone })}>
          <div className="banner-name">{room.name}</div>
          <div className="banner-blurb">
            <Icon.calendar />
            {closedBy ? 'Door closed' : 'Schedule'}
          </div>
        </button>
      ) : (
        <div className="banner framed" key={zone}>
          <div className="banner-name">{room.name}</div>
          <div className="banner-blurb">{QUIET_ZONES.includes(zone) && !/quiet/i.test(room.blurb) ? `${room.blurb} · Quiet room` : room.blurb}</div>
        </div>
      )}
      <button
        className={`status ${status}`}
        title="Who is here, and your progress"
        onClick={() => {
          const nextRoster = !roster
          if (nextRoster) useTaskView.setState({ folded: true })
          setRoster(nextRoster)
        }}
      >
        {status === 'online' ? `${count + 1} in the guildhouse` : status === 'connecting' ? 'Connecting…' : 'Offline, exploring solo'}
      </button>
      {roster && <Roster onClose={() => setRoster(false)} />}      {toast && (
        <div className="toast" key={toast.title}>
          <Icon.cheer />
          <div>
            <b>{toast.title}</b>
            <span>{toast.detail}</span>
          </div>
        </div>
      )}
      <Clock />
      <Pomodoro />
      <Ring />
      <Invites />
      <Alarm />
      <Knock />
      <Profile />
      <NotesPill />
      <TasksPill />
      <MiniMap />
      <div className="hint">{touch ? 'Tap to walk · pinch to zoom' : 'Click to walk · WASD to move · scroll to zoom'}</div>
    </div>
  )
}
