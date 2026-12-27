import { currentSpot, toolbarSpots, type ToolbarPosition } from './toolbarPosition'

/** A small drawing of the screen. Click where the toolbar should sit. */
export function ToolbarPlacement({ position, onPlace }: { position: ToolbarPosition; onPlace: (next: ToolbarPosition) => void }) {
  const here = currentSpot(position)
  return <div className="s-placement" role="group" aria-labelledby="s-placement-title">
    <p id="s-placement-title">Toolbar position</p>
    <div className="s-screen">
      <span className="s-screen-page" aria-hidden="true"><i/><i/><i/><i/></span>
      {toolbarSpots.map(spot => <button type="button" key={spot.id} data-spot={spot.id} aria-label={spot.label}
        aria-pressed={here === spot.id} autoFocus={here === spot.id} onClick={() => onPlace(spot.at)}><i/></button>)}
    </div>
    <small>Or drag the toolbar and let go. It snaps to the nearest edge.</small>
  </div>
}
