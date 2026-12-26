import { useEffect, useRef } from 'react'
import { mountMeridian } from './skyRenderer.js'

export function Meridian(){
  const canvas=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    if(!canvas.current||typeof IntersectionObserver==='undefined')return
    return mountMeridian(canvas.current,false)
  },[])
  return <div className="s-orbit"><div className="s-scene"><canvas ref={canvas} aria-hidden="true"/></div></div>
}
