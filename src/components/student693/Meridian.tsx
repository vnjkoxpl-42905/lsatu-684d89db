import { useEffect, useRef, useState } from 'react'
import { mountMeridian } from './skyRenderer.js'
import { Pause, Play } from 'lucide-react'

export function Meridian(){
  const canvas=useRef<HTMLCanvasElement>(null)
  const [paused,setPaused]=useState(()=>{
    try{return localStorage.getItem('lsatu.motion.meridian')==='off'}catch{return false}
  })
  useEffect(()=>{
    if(!canvas.current||typeof IntersectionObserver==='undefined')return
    return mountMeridian(canvas.current,paused)
  },[paused])
  return <>
    <div className="s-orbit"><div className="s-scene"><canvas ref={canvas} aria-hidden="true"/></div></div>
    <button type="button" className="s-motion" aria-label={paused?'Play animation':'Pause animation'} onClick={()=>{
      try{localStorage.setItem('lsatu.motion.meridian',paused?'on':'off')}catch{/* The current view can still pause. */}
      setPaused(!paused)
    }}>{paused?<Play size={15}/>:<Pause size={15}/>}</button>
  </>
}