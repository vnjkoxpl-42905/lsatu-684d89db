const files = import.meta.glob<string>('./assets/icons/*.webp', { eager: true, query: '?url', import: 'default' })

export type DeskIconName = 'book' | 'drill' | 'library' | 'messages' | 'notes' | 'piece' | 'results' | 'schedule' | 'sheet' | 'steps' | 'students' | 'tests' | 'timer'

/** One small object from the LSAT U icon set. They are rendered in 3D from one scene; the source is in ai-os, design/prototypes/student-icons-3d. */
export function DeskIcon({ name, size }: { name: DeskIconName; size: number }) {
  return <img className="s-desk-icon" src={files[`./assets/icons/${name}.webp`]} width={size} height={size} alt="" draggable={false} decoding="async"/>
}
