import { useCallback, useEffect, useState } from 'react'

export function useSavedMessages(actor:string|undefined,thread:string) {
  const key=actor?'student.saved.'+actor+'.'+thread:''
  const [failure,setFailure]=useState(false)
  const read=useCallback((): string[]|null=>{
    try{
      const ids=JSON.parse(localStorage.getItem(key)??'[]')
      return Array.isArray(ids)&&ids.every(x=>typeof x==='string')?ids:null
    }catch{return null}
  },[key])
  const [state,setState]=useState(()=>({key,ids:key?read():[]}))
  useEffect(()=>{
    const sync=()=>{
      const ids=key?read():[]
      setState({key,ids})
      setFailure(ids===null)
    }
    function storage(e:StorageEvent){if(e.key===null||e.key===key)sync()}
    sync()
    window.addEventListener('storage',storage)
    return ()=>window.removeEventListener('storage',storage)
  },[key,read])
  function toggle(id:string){
    if(!key)return
    const previous=read()
    if(previous===null){setFailure(true);return}
    const ids=previous.includes(id)?previous.filter(item=>item!==id):[id,...previous]
    try{localStorage.setItem(key,JSON.stringify(ids));setState({key,ids});setFailure(false)}
    catch{setFailure(true)}
  }
  return {saved:state.key===key?state.ids??[]:[],toggle,failure}
}
