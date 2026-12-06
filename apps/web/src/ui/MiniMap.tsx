import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { DOORS, GRID_H, GRID_W, ROOMS, zoneAt } from '@guildhouse/shared'
import { player, useGame } from '../game'
import { remotes, useNet } from '../net/net'
import './minimap.css'

// Where the map sits inside the frame, as percentages of the frame. Keep in step with .minimap-map in minimap.css.
const MAP_LEFT = 7.5
const MAP_TOP = 10.5
const MAP_WIDTH = 85
const MAP_HEIGHT = 79.5

// How long a finger must rest on a room before its name shows instead of walking there.
const LONG_PRESS_MS = 450

// Each room's picture on the map, drawn on a 24-unit grid with round strokes, and its size in map units.
const ICON = 3.2
const COUNCIL = 'M4 20h16M5 10h14M12 3.5l7.5 4.5h-15zM7 10v7M10.3 10v7M13.7 10v7M17 10v7'
const ROOM_ICONS: Record<string, string> = {
  // an open book
  library: 'M3 6.5c3-1.6 6-1.6 9 0v12.5c-3-1.6-6-1.6-9 0zM21 6.5c-3-1.6-6-1.6-9 0v12.5c3-1.6 6-1.6 9 0z',
  // a hall of columns
  councilA: COUNCIL,
  councilB: COUNCIL,
  // a laptop
  workroom: 'M5 5h14v9H5zM3 18h18M10 18v-4M14 18v-4',
  // a steaming cup
  kitchen: 'M5 9h11v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10.5h1.5a2 2 0 0 1 0 4H16M8.5 3.5c-.8 1 .8 2 0 3M12.5 3.5c-.8 1 .8 2 0 3',
  // a door
  entrance: 'M6.5 20.5V4.5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M4 20.5h16M14.5 12.5v.01',
  // music by the hearth
  tavern: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  // a leaf
  garden: 'M5 19C5 11 10.5 5 19.5 5c0 9-5.5 14.5-13.5 14.5M5 19l7.5-7.5',
  // a lotus
  meditation: 'M12 20c-4 0-8-2.5-9-7 3.5 0 6.5 1.5 9 4.5 2.5-3 5.5-4.5 9-4.5-1 4.5-5 7-9 7zM12 17.5c-2.2-3.5-2.2-8.5 0-13 2.2 4.5 2.2 9.5 0 13z',
  // a sprout
  focusGarden: 'M12 21v-9M12 12c0-4-3-6.5-7-6.5 0 4 3 6.5 7 6.5zM12 14.5c0-3 2.8-5.5 6.5-5.5 0 3.2-2.8 5.5-6.5 5.5z',
}

// Doorways as small brass tabs between the rooms: wide across a wall between rooms above and below,
// tall across a wall between rooms side by side.
const DOOR_TABS = DOORS.map((d) => {
  const sideways = !!zoneAt(d.x - 1, d.z) && !!zoneAt(d.x + 1, d.z)
  const w = sideways ? 0.75 : 1.2
  const h = sideways ? 1.2 : 0.75
  return { key: `${d.x},${d.z}`, x: d.x - w / 2, y: d.z - h / 2, w, h }
})

// The map in the corner: the guildhouse as tiles in a gilded frame (public/ui/minimap-frame.png). Indoor rooms are parchment,
// gardens are moss, each room carries a small picture of what it is for (its name shows on hover or a
// long press), the room you are in is outlined in gold, and you are the cream ring.
export function MiniMap() {
  const dot = useRef<SVGCircleElement>(null)
  const zone = useGame((s) => s.zone)
  const walkTo = useGame((s) => s.walkTo)
  const others = useRef(new Map<string, SVGCircleElement>())
  const ids = useNet((s) => s.ids)
  // The room whose name tag is showing: on hover with a mouse, or after a long press on a touch screen.
  const [named, setNamed] = useState<string | null>(null)
  const press = useRef<{ timer: number; held: boolean }>({ timer: 0, held: false })
  const hideTag = useRef(0)
  const pressDown = (e: PointerEvent, id: string) => {
    if (e.pointerType === 'mouse') return
    press.current.held = false
    clearTimeout(press.current.timer)
    press.current.timer = window.setTimeout(() => {
      press.current.held = true
      setNamed(id)
      clearTimeout(hideTag.current)
      hideTag.current = window.setTimeout(() => setNamed(null), 1600)
    }, LONG_PRESS_MS)
  }
  const pressUp = () => clearTimeout(press.current.timer)
  useEffect(() => () => (clearTimeout(press.current.timer), clearTimeout(hideTag.current)), [])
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
  // The tag sits just above the room, placed in the frame's own percentages (see minimap.css).
  const room = named ? ROOMS.find((r) => r.id === named) : null
  const tag = room && {
    name: room.name,
    left: MAP_LEFT + (((room.x0 + room.x1) / 2 + 0.5) / GRID_W) * MAP_WIDTH,
    top: MAP_TOP + (room.z0 / GRID_H) * MAP_HEIGHT,
  }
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
          role="button"
          aria-label={`Walk to ${r.name}`}
          onPointerEnter={(e) => e.pointerType === 'mouse' && setNamed(r.id)}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setNamed((n) => (n === r.id ? null : n))}
          onPointerDown={(e) => pressDown(e, r.id)}
          onPointerUp={pressUp}
          onPointerCancel={pressUp}
          onContextMenu={(e) => e.preventDefault()}
          onClick={() => {
            // A long press only shows the name; it does not send you walking.
            if (press.current.held) return void (press.current.held = false)
            walkTo((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2)
          }}
        />
      ))}
      {ROOMS.map((r) => {
        const d = ROOM_ICONS[r.id]
        if (!d) return null
        const cx = (r.x0 + r.x1) / 2
        const cz = (r.z0 + r.z1) / 2
        return <path key={`${r.id}-icon`} className={`room-icon ${r.outdoor ? 'outdoor' : ''}`} transform={`translate(${cx - ICON / 2} ${cz - ICON / 2}) scale(${ICON / 24})`} d={d} />
      })}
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
      {tag && (
        <div className="minimap-tag" style={{ left: `${tag.left}%`, top: `${tag.top}%` }} aria-hidden="true">
          {tag.name}
        </div>
      )}
    </div>
  )
}
