import * as Menu from '@radix-ui/react-dropdown-menu'
import { Check, ChevronDown } from 'lucide-react'

type Work = { key:string; title:string; meta:string }

/** Swaps which assignment the featured card on Home shows. It never opens or changes the work itself. */
export function FeaturedWorkMenu({items,value,onChange}:{items:Work[]; value:string; onChange:(key:string)=>void}) {
  return <Menu.Root>
    <Menu.Trigger asChild>
      <button type="button" className="s-switch-work" aria-label="Change featured work">
        Change<ChevronDown size={16} aria-hidden="true"/>
      </button>
    </Menu.Trigger>
    <Menu.Portal>
      <Menu.Content className="s-work-menu" align="start" sideOffset={8} collisionPadding={12} loop>
        <Menu.RadioGroup value={value} onValueChange={onChange}>
          {items.map(item=><Menu.RadioItem key={item.key} value={item.key} textValue={item.title} className="s-work-option">
            <span><strong>{item.title}</strong>{item.meta&&<small>{item.meta}</small>}</span>
            <Menu.ItemIndicator className="s-work-check"><Check size={16} aria-hidden="true"/></Menu.ItemIndicator>
          </Menu.RadioItem>)}
        </Menu.RadioGroup>
      </Menu.Content>
    </Menu.Portal>
  </Menu.Root>
}
