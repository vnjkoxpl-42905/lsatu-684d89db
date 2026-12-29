import type { PeekArt as Name } from './navPeeks'

const files = import.meta.glob<string>('./assets/panels/*.webp', { eager: true, query: '?url', import: 'default' })

/** The object beside a panel's links. Modelled and path traced in Blender as one lacquer, brass and ivory set, each in its own panel's colour; the source is panels-colour.py in ai-os, design/prototypes/student-panel-art-blender. */
export function PeekArt({ name }: { name: Name }) {
  return <img src={files[`./assets/panels/${name}.webp`]} width={204} height={204} alt="" draggable={false} decoding="async"/>
}
