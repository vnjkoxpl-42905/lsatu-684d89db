import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QuestionCitation } from './QuestionCitation'

const index = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
const banks = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
vi.mock('@/components/questionfinder/useFinderAddressIndex', () => ({ useFinderAddressIndex: () => index.value }))
vi.mock('@/components/questionfinder/useQuestionFinderBanks', () => ({ useQuestionFinderBanks: () => banks.value }))

const question = (qnum: number, stimulus: string) => ({ qid: `PT101-S1-Q${qnum}`, pt: 101, section: 1, qnum, qtype: 'Flaw', stimulus, questionStem: 'Which one describes a flaw?' })
const insert = vi.fn()
const field = () => screen.getByRole('searchbox', { name: 'Find a question to add' })
const type = (value: string) => fireEvent.change(field(), { target: { value } })

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
  index.value = { tests: [{ pt: 101, sections: [{ section: 1, lr: [1, 2, 3], rc: [] }] }, { pt: 102, sections: [] }], loading: false, failed: false, retry: vi.fn() }
  banks.value = { lr: [question(1, 'The river dried after a long drought.'), question(2, 'Farmers sold more fertilizer.')], rcPassages: [], rcQuestions: [], loading: false, error: null, retry: vi.fn() }
  render(<QuestionCitation insert={insert} disabled={false}/>)
  fireEvent.click(screen.getByRole('button', { name: 'Question' }))
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('Add a question', () => {
  it('offers every PrepTest at once and walks to one question by clicks', () => {
    fireEvent.click(screen.getByRole('button', { name: 'PrepTest 101' }))
    fireEvent.click(screen.getByRole('button', { name: /Section 1/ }))
    expect(insert).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Question 3' }))
    expect(insert).toHaveBeenCalledExactlyOnceWith('PT 101 · S1 · Q3 · LR')
  })

  it('narrows a half-typed PrepTest and never adds on Enter until a question is named', () => {
    type('pt10')
    expect(screen.getAllByRole('button', { name: /^PrepTest/ })).toHaveLength(2)
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(field()).toHaveValue('PT 101 ')
    type('PT 101 S1')
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(insert).not.toHaveBeenCalled()
    type('PT 101 S1 Q2')
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(insert).toHaveBeenCalledExactlyOnceWith('PT 101 · S1 · Q2 · LR')
  })

  it('finds words, and shows the closest questions when none has them all', async () => {
    type('long drought')
    fireEvent.click(await screen.findByRole('button', { name: /PT 101 · S1 · Q1 · LR/ }))
    expect(insert).toHaveBeenCalledWith('PT 101 · S1 · Q1 · LR')
    fireEvent.click(screen.getByRole('button', { name: 'Question' }))
    type('drought volcano')
    expect(await screen.findByText('Closest matches')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /S1 · Q1 · LR/ })).toBeInTheDocument()
    type('volcano')
    expect(await screen.findByText(/No question has those words/)).toBeInTheDocument()
  })

  it('goes back a step from the trail above the choices', () => {
    type('PT 101 S1')
    fireEvent.click(screen.getByRole('button', { name: 'PT 101' }))
    expect(screen.getByRole('button', { name: /Section 1/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'All PrepTests' }))
    expect(screen.getByRole('button', { name: 'PrepTest 102' })).toBeInTheDocument()
  })
})
