import type { PeekArt as Name } from './navPeeks'

const files = import.meta.glob<string>('./assets/panels/*.webp', { eager: true, query: '?url', import: 'default' })

/** The object beside a panel's links. Modelled in Claude's 3D Builds and rendered with one light; the source is in ai-os, design/prototypes/student-panel-art-3d. */
export function PeekArt({ name }: { name: Name }) {
  return <img src={files[`./assets/panels/${name}.webp`]} width={168} height={168} alt="" draggable={false} decoding="async"/>
}
