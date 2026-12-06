import { useEffect, useState } from 'react'
import type { AvatarLook } from '../look'
import { portraitPublicUrl, uploadPortrait } from '../account'
import { portraitKey, renderPortrait } from './render'

// Each look's picture, found once per visit: the shared copy in storage if someone has made it,
// otherwise drawn here and shared for the next person.
const found = new Map<string, Promise<string>>()

async function find(key: string, look: AvatarLook): Promise<string> {
  const shared = portraitPublicUrl(key)
  if (shared) {
    const head = await fetch(shared, { method: 'HEAD' }).catch(() => null)
    if (head?.ok) return shared
  }
  const blob = await renderPortrait(look)
  void uploadPortrait(key, blob)
  return URL.createObjectURL(blob)
}

export function portraitUrl(look: AvatarLook): Promise<string> {
  const key = portraitKey(look)
  let url = found.get(key)
  if (!url) {
    url = find(key, look)
    found.set(key, url)
    url.catch(() => found.delete(key))
  }
  return url
}

// The picture's address, or null while it is on its way. 'failed' when this browser cannot draw it.
export function usePortrait(look: AvatarLook): string | null | 'failed' {
  const key = portraitKey(look)
  const [state, setState] = useState<{ key: string; url: string | 'failed' } | null>(null)
  useEffect(() => {
    let live = true
    portraitUrl(look).then(
      (url) => live && setState({ key, url }),
      () => live && setState({ key, url: 'failed' }),
    )
    return () => {
      live = false
    }
    // The key covers every part of the look that shows in the picture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return state?.key === key ? state.url : null
}
