import { describe, expect, it } from 'vitest'
import type { FinderAddressTest } from '@/components/questionfinder/useFinderAddressIndex'
import { pickerView, readTypedAddress, type PickerView } from './questionPicker'

const lr = (section: number, count: number) => ({ section, lr: Array.from({ length: count }, (_, i) => i + 1), rc: [] })
const rc = { section: 3, lr: [], rc: [
  { id: 1, position: 1, title: 'Draped canvas', questions: [1, 2, 3].map(number => ({ id: number, number })) },
  { id: 2, position: 2, title: null, questions: [4, 5, 12].map(number => ({ id: number, number })) },
] }
const tests = [{ pt: 158, sections: [lr(1, 25)] }, { pt: 101, sections: [lr(1, 24), lr(2, 25), rc] }, { pt: 102, sections: [lr(1, 25)] }] as unknown as FinderAddressTest[]
const see = (query: string) => pickerView(query, tests)
const addresses = (view: PickerView) => view.step === 'questions' ? view.groups.flatMap(group => group.questions.map(question => question.address)) : []

describe('readTypedAddress', () => {
  it.each([
    ['p', { pt: '' }], ['pt', { pt: '' }], ['pt10', { pt: '10' }], ['PT 101', { pt: '101' }], ['101 s', { pt: '101' }], ['101 s2', { pt: '101', section: '2' }],
    ['PT101-S2-Q5', { pt: '101', section: '2', qnum: '5' }], ['101 2 5', { pt: '101', section: '2', qnum: '5' }],
    ['PT 101 Q5', { pt: '101', qnum: '5' }], ['PT 101 · S2 · Q1 · LR', { pt: '101', section: '2', qnum: '1' }],
    ['preptest 101 section 3 passage 2', { pt: '101', section: '3', passage: '2' }], ['101 s3 p2', { pt: '101', section: '3', passage: '2' }],
  ])('reads %s', (typed, address) => expect(readTypedAddress(typed)).toEqual(address))

  it.each(['drought', 'test of character', '1890 census', 'section', 'the argument 12'])('leaves "%s" as words to look for', typed => {
    expect(readTypedAddress(typed)).toBeNull()
  })
})

describe('pickerView', () => {
  it('shows every PrepTest before anything is typed, and narrows them with each number', () => {
    expect(see('')).toMatchObject({ step: 'tests', tests: [{ pt: 101 }, { pt: 102 }, { pt: 158 }] })
    expect(see('pt10')).toMatchObject({ step: 'tests', tests: [{ pt: 101 }, { pt: 102 }] })
    expect(see('pt')).toMatchObject({ step: 'tests', tests: [{ pt: 101 }, { pt: 102 }, { pt: 158 }] })
  })

  it('goes from the test to its sections to the question', () => {
    expect(see('101')).toMatchObject({ step: 'sections', test: { pt: 101 } })
    expect(addresses(see('101 s2'))).toHaveLength(25)
    expect(addresses(see('101 s2 q2'))).toEqual(['PT 101 · S2 · Q2 · LR', ...[20, 21, 22, 23, 24, 25].map(q => `PT 101 · S2 · Q${q} · LR`)])
  })

  it('offers a passage and its questions, in the address format the rest of the app reads', () => {
    const view = see('101 s3')
    expect(view.step === 'questions' && view.groups.map(group => [group.title, group.address])).toEqual([
      ['Passage 1, Draped canvas', 'PT 101 · S3 · Passage 1 · RC'], ['Passage 2', 'PT 101 · S3 · Passage 2 · RC'],
    ])
    expect(addresses(see('101 s3 p2'))).toEqual(['PT 101 · S3 · Q4 · RC', 'PT 101 · S3 · Q5 · RC', 'PT 101 · S3 · Q12 · RC'])
  })

  it('names one question only when it was typed in full', () => {
    expect(see('101 s2')).toHaveProperty('exact', undefined)
    expect(see('101 s2 q60')).toHaveProperty('exact', undefined)
    expect(see('101 q2')).toHaveProperty('exact', undefined)
    expect(see('101 s2 q2')).toHaveProperty('exact', 'PT 101 · S2 · Q2 · LR')
    expect(see('101 s3 p2')).toHaveProperty('exact', 'PT 101 · S3 · Passage 2 · RC')
  })

  it('finds a question number in every section when no section was typed', () => {
    expect(addresses(see('PT 101 Q2'))).toEqual(['PT 101 · S1 · Q2 · LR', 'PT 101 · S2 · Q2 · LR', 'PT 101 · S3 · Q2 · RC'])
  })

  it('says what is missing and still offers something to pick', () => {
    expect(see('pt 90')).toMatchObject({ step: 'tests', missing: 'There is no PrepTest 90 here.', tests: { length: 3 } })
    expect(see('102 s4')).toMatchObject({ step: 'sections', missing: 'PrepTest 102 has no Section 4 here.' })
    expect(addresses(see('102 s1 q60'))).toHaveLength(25)
  })

  it('leaves words, and a list that has not loaded, to the text search', () => {
    expect(see('drought')).toEqual({ step: 'text' })
    expect(pickerView('', [])).toEqual({ step: 'text' })
  })
})
