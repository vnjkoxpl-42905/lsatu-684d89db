import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import OfficialDrillFrame from '@/components/drill/official/OfficialDrillFrame'
import OfficialQuestionPane from '@/components/drill/official/OfficialQuestionPane'
import OfficialSmartDrillBar from '@/components/drill/official/OfficialSmartDrillBar'
import { user } from './mocks'
import { SmartDrillProgress, scoreSmartAnswer } from '@/components/drill/SmartDrillProgress'
import type { DrillSession } from '@/types/drill'

const items = [
  { qid:'demo-1', stimulus:'Every book on the reading list is available at the library. Some books on the reading list are novels.',
    questionStem:'Which one of the following must be true?',
    answerChoices:{ A:'Every novel is on the reading list.', B:'Some novels are available at the library.', C:'Every library book is on the reading list.', D:'Some novels are unavailable at the library.', E:'No library book is a novel.' }, answer:'B' },
  { qid:'demo-2', stimulus:'The city extended library hours in June. In July, more people visited the library than in May. The new hours must have caused the increase.',
    questionStem:'Which one of the following most weakens the argument?',
    answerChoices:{ A:'A popular free summer program began at the library in July.', B:'The library opens seven days a week.', C:'The new hours appeared on the city website.', D:'July has the same number of days as May.', E:'Several residents asked for longer hours in April.' }, answer:'A' },
  { qid:'demo-3', stimulus:'Only staff members can enter the archive. Lee entered the archive.',
    questionStem:'Which one of the following follows logically?',
    answerChoices:{ A:'All staff members entered the archive.', B:'Lee has a key.', C:'Lee is a staff member.', D:'Lee is the only staff member.', E:'The archive was open all day.' }, answer:'C' },
]

export default function SmartDrillFixture() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [index,setIndex] = useState(0)
  const [pick,setPick] = useState('')
  const [flag,setFlag] = useState(false)
  const [eliminated,setEliminated] = useState(new Set<string>())
  const [attempts,setAttempts] = useState<DrillSession['attempts']>(new Map())
  const q = items[index]
  const saved = attempts.has(q.qid)
  const end = () => navigate('/practice/drills?section=lr')
  function next() {
    if (index === items.length-1) return end()
    setIndex(index+1)
    setPick('')
    setFlag(false)
    setEliminated(new Set())
  }
  if (params.get('drill') !== 'smart-drill') return null
  return <OfficialDrillFrame notepadEnabled={false} header={<div className="px-5 py-3 font-semibold">Smart Drill · Sample questions</div>}>
    <OfficialQuestionPane key={q.qid} question={q} displayNumber={index+1} selectedAnswer={pick}
      eliminatedAnswers={eliminated} isFlagged={flag} answerRevealed={saved} correctAnswer={q.answer}
      highlights={[]} highlightMode="none" onAnswerSelect={setPick} onToggleFlag={()=>setFlag(!flag)}
      onEliminate={letter=>{const updated=new Set(eliminated);if(!updated.delete(letter))updated.add(letter);setEliminated(updated)}}
      onTextSelection={()=>false} onHighlightClick={()=>{}}/>
    <OfficialSmartDrillBar primaryAction={saved?'next':'submit'} primaryDisabled={!pick}
      primaryLabel={saved && index===items.length-1?'Finish':undefined}
      pager={<SmartDrillProgress/>}
      onSubmit={()=>{
        if (!pick||saved) return
        scoreSmartAnswer(user.id, crypto.randomUUID(), pick===q.answer)
        setAttempts(new Map(attempts).set(q.qid,{selectedAnswer:pick,correct:pick===q.answer,timeMs:0,timestamp:Date.now()}))
      }} onNext={next} onSkip={next} skipDisabled={saved} onEnd={end}/>
  </OfficialDrillFrame>
}
