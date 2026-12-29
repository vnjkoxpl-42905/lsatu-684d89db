import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import AppLoading from './AppLoading'
import { preloadRcPlayer } from '@/lib/routePreload'

/** True for a link that starts a Reading Comprehension drill by itself, such as RC Smart Drill on Home. */
export function startsRcDrill(search: string) {
  const params = new URLSearchParams(search)
  return params.get('section') === 'rc' && params.get('start') === '1'
}

/**
 * Covers the whole page while such a link opens its drill. The builder does the
 * work, so without this the student watches it draw itself and then vanish.
 * It is the same screen every other wait shows, so the handover to the player is not seen.
 */
export default function OpeningDrill() {
  useEffect(() => {
    preloadRcPlayer()
    // The page underneath is hidden, so the keyboard must not reach it either.
    const root = document.getElementById('root')
    root?.setAttribute('inert', '')
    return () => root?.removeAttribute('inert')
  }, [])
  return createPortal(<div className="app-loading-cover"><AppLoading label="Opening your drill" /></div>, document.body)
}
