import * as React from 'react';
import { useStudentDesign } from '@/components/student693/StudentDesign';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ChevronDown, ChevronUp, CheckCircle, XCircle, Clock, ArrowLeft } from 'lucide-react';
import type { DrillSession } from '@/types/drill';
import { questionBank } from '@/lib/questionLoader';
import { cn } from '@/lib/utils';

const QuestionMessage = React.lazy(() => import('@/components/student693/QuestionMessage'));

interface PracticeSetResultsProps {
  session: DrillSession;
  /**
   * The in-runner review flows. Optional because this view is also rendered
   * outside the runner — a finished guided drill reopened from the Classroom
   * has no live session to hand back to, so it shows the same scorecard without
   * the two review buttons.
   */
  onReviewWrong?: () => void;
  onReviewAll?: () => void;
  onBack: () => void;
  /** Heading. Defaults to the practice-set wording. */
  title?: string;
  /** Offered when a finished run can be taken again on a fresh draw. */
  onRetry?: () => void;
  retryLabel?: string;
  /** Sits under the heading, e.g. when the run was completed. */
  subtitle?: string;
}

export function PracticeSetResults({
  session,
  onReviewWrong,
  onReviewAll,
  onBack,
  title = 'Practice Set Results',
  onRetry,
  retryLabel = 'Start a fresh attempt',
  subtitle,
}: PracticeSetResultsProps) {
  const student = useStudentDesign();
  const [outcome,setOutcome] = React.useState<'all'|'missed'|'blank'>('all')
  const [revealed,setShowAnswers] = React.useState(false)
  const showAnswers = !student || revealed
  const [expandedRows, setExpandedRows] = React.useState<Set<string>>(new Set());
  
  // Calculate stats
  const stats = React.useMemo(() => {
    const questionStats = session.questionQueue.map(qid => {
      const attempt = session.attempts.get(qid);
      const question = questionBank.getQuestion(qid);
      
      return {
        qid,
        question,
        attempt,
        answered: !!attempt?.selectedAnswer,
        correct: attempt?.correct || false,
      };
    });
    
    const answered = questionStats.filter(s => s.answered).length;
    const correct = questionStats.filter(s => s.correct).length;
    const totalTime = Array.from(session.attempts.values()).reduce((sum, a) => sum + (a.timeMs || 0), 0);
    const avgTime = answered > 0 ? Math.round(totalTime / answered) : 0;
    
    const times = Array.from(session.attempts.values())
      .map(a => a.timeMs || 0)
      .filter(t => t > 0)
      .sort((a, b) => a - b);
    const medianTime = times.length > 0 ? times[Math.floor(times.length / 2)] : 0;
    
    return {
      total: session.questionQueue.length,
      answered,
      correct,
      accuracy: answered > 0 ? Math.round((correct / answered) * 100) : 0,
      totalTime,
      avgTime,
      medianTime,
      questionStats,
    };
  }, [session]);
  
  const formatTime = (ms: number) => {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  };
  
  const toggleRow = (qid: string) => {
    setExpandedRows(prev => {
      const newSet = new Set(prev);
      if (newSet.has(qid)) {
        newSet.delete(qid);
      } else {
        newSet.add(qid);
      }
      return newSet;
    });
  };
  
  const wrongCount = stats.questionStats.filter(s => s.answered && !s.correct).length;
  
  return (
    <div className={cn("min-h-screen bg-background p-4",student && "s-results-page")}>
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <Button variant="ghost" onClick={onBack}>
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back
          </Button>
          <div className="text-center">
            <h1 className="text-2xl font-bold">{title}</h1>
            {subtitle && <p className="text-sm text-muted-foreground mt-1">{subtitle}</p>}
          </div>
          <div className="w-20" />
        </div>
        
        {/* Summary Stats */}
        <Card className="p-6">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div className="text-center">
              <div className="text-3xl font-bold text-primary">{stats.answered}</div>
              <div className="text-sm text-muted-foreground">Answered</div>
            </div>
            <div className="text-center">
              <div className="text-3xl font-bold text-green-600">{stats.correct}</div>
              <div className="text-sm text-muted-foreground">Correct</div>
            </div>
            <div className="text-center">
              <div className="text-3xl font-bold text-destructive">{stats.answered - stats.correct}</div>
              <div className="text-sm text-muted-foreground">Incorrect</div>
            </div>
            <div className="text-center">
              <div className="text-3xl font-bold">{stats.accuracy}%</div>
              <div className="text-sm text-muted-foreground">Accuracy</div>
            </div>
            <div className="text-center">
              <div className="text-3xl font-bold">{formatTime(stats.totalTime)}</div>
              <div className="text-sm text-muted-foreground">Total Time</div>
            </div>
          </div>
          
          <div className="mt-4 pt-4 border-t grid grid-cols-2 gap-4 text-center">
            <div>
              <div className="text-xl font-semibold">{formatTime(stats.avgTime)}</div>
              <div className="text-xs text-muted-foreground">Avg Time/Question</div>
            </div>
            <div>
              <div className="text-xl font-semibold">{formatTime(stats.medianTime)}</div>
              <div className="text-xs text-muted-foreground">Median Time</div>
            </div>
          </div>
        </Card>
        
        {/* Review Actions */}
        <div className="flex flex-wrap gap-3 justify-center">
          {onReviewWrong && (
            <Button onClick={onReviewWrong} disabled={wrongCount === 0}>
              Review Wrong ({wrongCount})
            </Button>
          )}
          {onReviewAll && (
            <Button variant="outline" onClick={onReviewAll}>
              Review All
            </Button>
          )}
          {onRetry && <Button onClick={onRetry}>{retryLabel}</Button>}
        </div>
        
        {student && <div className="s-review-filters" role="group" aria-label="Question outcomes">
          <button aria-pressed={outcome==='all'} onClick={()=>setOutcome('all')}>All {stats.total}</button>
          <button aria-pressed={outcome==='missed'} disabled={!wrongCount} onClick={()=>setOutcome('missed')}>Missed {wrongCount}</button>
          <button aria-pressed={outcome==='blank'} disabled={stats.total===stats.answered} onClick={()=>setOutcome('blank')}>Unanswered {stats.total-stats.answered}</button>
          <label><input type="checkbox" role="switch" checked={showAnswers} onChange={()=>setShowAnswers(!showAnswers)}/> Show answers</label>
        </div>}
        {/* Question List */}
        <Card className="divide-y">
          {stats.questionStats.map((stat, index) => {
            if (!stat.question || (outcome==='missed' && (!stat.answered||stat.correct)) || (outcome==='blank'&&stat.answered)) return null;
            const isExpanded = expandedRows.has(stat.qid);
            
            return (
              <div key={stat.qid} className="p-4" data-status={!stat.answered?'blank':stat.correct?'right':'missed'}>
                <div 
                  role="button" tabIndex={0} aria-expanded={isExpanded}
                  onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggleRow(stat.qid)}}}
                  className={cn("flex items-center gap-4 cursor-pointer hover:bg-accent/50 -m-4 p-4 rounded-md transition-colors", student && "s-review-item")}
                  onClick={() => toggleRow(stat.qid)}
                >
                  {/* Question Number */}
                  <div className="text-sm font-mono text-muted-foreground w-8">
                    {index + 1}.<span className="sr-only">{!stat.answered?'Unanswered':stat.correct?'Correct':'Missed'}</span>
                  </div>
                  
                  {/* Status Icon */}
                  <div className="shrink-0">
                    {stat.correct ? (
                      <CheckCircle className="w-5 h-5 text-green-600" />
                    ) : stat.answered ? (
                      <XCircle className="w-5 h-5 text-destructive" />
                    ) : (
                      <div className="w-5 h-5 rounded-full border-2 border-muted-foreground" />
                    )}
                  </div>
                  
                  {/* Question Info */}
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">
                        PT{stat.question.pt}-S{stat.question.section}-Q{stat.question.qnum}
                      </span>
                      <Badge variant="outline" className="text-xs">
                        {stat.question.qtype}
                      </Badge>
                      <Badge variant="secondary" className="text-xs">
                        L{stat.question.difficulty}
                      </Badge>
                    </div>
                  </div>
                  
                  {/* Answer & Time */}
                  <div className="flex items-center gap-4 text-sm">
                    {(student || stat.attempt) && !stat.answered && showAnswers && <span>Correct answer {stat.question.correctAnswer}</span>}
                    {stat.attempt && (
                      <>
                        {showAnswers && stat.answered && <div className="flex items-center gap-2">
                          <span className="text-muted-foreground">Your answer</span>
                          <Badge variant={stat.correct ? "default" : "destructive"}>
                            {stat.attempt.selectedAnswer}
                          </Badge>
                        </div>}
                        {showAnswers && stat.answered && !stat.correct && (
                          <div className="flex items-center gap-2">
                            <span className="text-muted-foreground">Correct answer</span>
                            <Badge variant="outline">
                              {stat.question.correctAnswer}
                            </Badge>
                          </div>
                        )}
                        <div className="flex items-center gap-1 text-muted-foreground">
                          <Clock className="w-3 h-3" />
                          <span>{formatTime(stat.attempt.timeMs || 0)}</span>
                        </div>
                        {stat.attempt.confidence && (
                          <div className="flex items-center gap-1">
                            <span className="text-xs text-muted-foreground">Confidence:</span>
                            <Badge variant="secondary" className="text-xs">
                              {stat.attempt.confidence}/5
                            </Badge>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                  
                  {/* Expand Icon */}
                  {isExpanded ? (
                    <ChevronUp className="w-4 h-4 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-muted-foreground" />
                  )}
                </div>
                
                {/* Expanded Details */}
                {isExpanded && student && <div className="mt-4">
                  <React.Suspense fallback={null}>
                    <QuestionMessage address={`PT ${stat.question.pt} · S${stat.question.section} · Q${stat.question.qnum} · LR`}
                      answer={showAnswers ? stat.attempt?.selectedAnswer ?? undefined : undefined} />
                  </React.Suspense>
                </div>}
                {isExpanded && stat.attempt && (
                  <div className="mt-4 pl-16 space-y-2 text-sm">
                    {stat.attempt.switchCount !== undefined && stat.attempt.switchCount > 0 && (
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">Answer changes:</span>
                        <Badge variant="outline">{stat.attempt.switchCount}</Badge>
                      </div>
                    )}
                    {stat.attempt.revisitCount !== undefined && stat.attempt.revisitCount > 0 && (
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">Times revisited:</span>
                        <Badge variant="outline">{stat.attempt.revisitCount}</Badge>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </Card>
      </div>
    </div>
  );
}
