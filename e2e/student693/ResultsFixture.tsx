import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { questionBank } from '@/lib/questionLoader'
import { PracticeSetResults } from '@/components/drill/PracticeSetResults'
import { BlindReviewResults } from '@/components/drill/BlindReviewResults'
import { SectionReportView } from '@/components/section-report/SectionReportView'
import type { DrillSession, BlindReviewResult } from '@/types/drill'
import type { SectionReportData } from '@/components/section-report/sectionReportModel'

export function ResultsFixture({kind}:{kind:string}){
 const navigate=useNavigate()
 const [ready,setReady]=useState(false)
 useEffect(()=>{void questionBank.load().then(()=>setReady(true))},[])
 if(!ready)return <p>Loading questions…</p>
 const questions=questionBank.getAllQuestions().slice(0,6)
 const stats=questions.map((q,i)=>{
   const initialAnswer=i===4?null:i===2?(q.correctAnswer==='A'?'B':'A'):q.correctAnswer
   return {...q,qnum:i+1,initialAnswer,initialCorrect:initialAnswer===q.correctAnswer,timeMs:30000,brChanged:i===2,brAnswer:i===2?q.correctAnswer:initialAnswer,brCorrect:i!==4,flagged:i===2}
 })
 const session={questionQueue:stats.map(q=>q.qid),attempts:new Map(stats.filter(q=>q.initialAnswer||location.search.includes("visited")).map(q=>[q.qid,{selectedAnswer:q.initialAnswer,timeMs:q.timeMs,correct:q.initialCorrect}]))} as unknown as DrillSession
 const back=()=>navigate('/practice/drills')
 if(kind==='blind'){
   const results=stats.filter(q=>q.initialAnswer).map(q=>({...q,preAnswer:q.initialAnswer,preCorrect:q.initialCorrect,correct:q.brCorrect})) as unknown as BlindReviewResult[]
   return <BlindReviewResults session={session} results={results} onFinish={back}/>
 }
 if(kind==='section'){
   const data={stats,pt:101,section:1,initialScore:4,initialTotal:6,initialPercent:67,brScore:5,brPercent:83,brDelta:1,brUsed:true,totalTimeMs:180000,avgTimeMs:30000,unansweredCount:1,predictedScore:null,showPredictionStatus:false,analysis:null,analysisSource:null,sectionClock:null,hasDetail:true} as unknown as SectionReportData
   return <SectionReportView data={data} title="Section results" onBack={back}/>
 }
 return <PracticeSetResults session={session} onBack={back} title="Logical Reasoning"/>
}
