import { useRef } from 'react'
import type { AvatarLook } from '../look'
import { usePortrait } from '../portrait/usePortrait'

// Someone's profile picture: their wizard, photographed from the 3D model in their colours.
export function Portrait({ look }: { look: AvatarLook }) {
  const url = usePortrait(look)
  // While a new look is on its way (picking swatches), keep showing the last picture rather than a gap.
  const last = useRef<string | null>(null)
  if (url === 'failed') return <FlatPortrait look={look} />
  if (url) last.current = url
  const shown = url ?? last.current
  return <div className="portrait">{shown && <img src={shown} alt="" draggable={false} />}</div>
}

// The flat drawing, for browsers that cannot draw 3D.
function FlatPortrait({ look }: { look: AvatarLook }) {
  return (
    <svg className="portrait" viewBox="0 0 96 96" aria-hidden="true">
      <rect width="96" height="96" fill="#1b2a3f" />
      <path d="M0 70h96v26H0z" fill="#22344d" />
      {/* cloak, with its collar */}
      <path d="M22 96c0-20 10-30 26-30s26 10 26 30z" fill={look.robe} stroke="#05090f" strokeWidth="2" strokeLinejoin="round" />
      <path d="M38 67l10 11 10-11-10-3z" fill={look.trim} stroke="#05090f" strokeWidth="2" strokeLinejoin="round" />
      {/* head and hair */}
      <circle cx="48" cy="47" r="17" fill={look.skin} stroke="#05090f" strokeWidth="2" />
      <path d="M31 46c0-12 7-18 17-18s17 6 17 18c-4-6-9-9-17-9s-13 3-17 9z" fill={look.hair} stroke="#05090f" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="42" cy="49" r="2" fill="#05090f" />
      <circle cx="54" cy="49" r="2" fill="#05090f" />
      <path d="M43 56q5 4 10 0" fill="none" stroke="#05090f" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
