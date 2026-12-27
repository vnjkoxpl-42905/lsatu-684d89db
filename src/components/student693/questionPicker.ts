import type { FinderAddressSection, FinderAddressTest } from '@/components/questionfinder/useFinderAddressIndex'

type Address = { pt: string; section?: string; passage?: string; qnum?: string }
type Label = keyof Address
const labels: Record<string, Label> = {
  p: 'pt', pt: 'pt', prep: 'pt', preptest: 'pt', test: 'pt',
  s: 'section', sec: 'section', section: 'section', q: 'qnum', question: 'qnum', passage: 'passage',
}

/** Reads an address while it is still being typed: "pt10", "101 s", "PT 101 S2 Q1". Null means the words are text to look for. */
export function readTypedAddress(input: string): Address | null {
  const words = input.toLowerCase().replace(/([a-z])(?=\d)|(\d)(?=[a-z])/g, '$1$2 ').split(/[\s.,:#/·-]+/).filter(Boolean)
  const address: Partial<Address> = {}
  let next: Label | null = null
  let named = false
  for (const word of words) {
    if (word === 'lr' || word === 'rc' || word === 'practice') continue
    if (/^\d+$/.test(word)) {
      const field: Label = next ?? (address.pt === undefined ? 'pt' : address.section === undefined && Number(word) <= 4 ? 'section' : 'qnum')
      if (address[field] !== undefined || word.length > (field === 'pt' ? 3 : 2)) return null
      address[field] = word
      next = null
      continue
    }
    // After a PrepTest number, "p" is a passage.
    const label: Label | undefined = word === 'p' && address.pt !== undefined ? 'passage' : labels[word]
    if (!label || next) return null
    if (label === 'pt') named = named || word !== 'test'
    next = label
  }
  if (address.pt === undefined && !(named && next === 'pt')) return null
  return { ...address, pt: address.pt ?? '' }
}

export type PickerGroup = { key: string; title: string; address?: string; questions: { number: number; address: string }[] }
export type PickerView =
  | { step: 'text' }
  | { step: 'tests'; tests: FinderAddressTest[]; missing?: string }
  | { step: 'sections'; test: FinderAddressTest; missing?: string }
  /** `exact` is the one address that was typed in full, if there is one. */
  | { step: 'questions'; test: FinderAddressTest; section?: number; groups: PickerGroup[]; exact?: string }

export const sectionKind = (section: FinderAddressSection) => section.rc.length ? 'Reading Comprehension' : 'Logical Reasoning'
export const sectionSize = (section: FinderAddressSection) => section.lr.length || section.rc.reduce((sum, passage) => sum + passage.questions.length, 0)

function groupsOf(pt: number, section: FinderAddressSection, typed: Address, title?: string): PickerGroup[] {
  const at = `PT ${pt} · S${section.section} · `
  const wanted = typed.qnum
  const pick = (numbers: number[], bank: 'LR' | 'RC') => numbers
    .filter(number => !wanted || (title ? String(number) === wanted : String(number).startsWith(wanted)))
    .map(number => ({ number, address: `${at}Q${number} · ${bank}` }))
  const groups: PickerGroup[] = section.lr.length
    ? typed.passage ? [] : [{ key: `${section.section}`, title: title ?? 'Questions', questions: pick(section.lr, 'LR') }]
    : section.rc.filter(passage => !typed.passage || String(passage.position) === typed.passage).map(passage => ({
      key: `${section.section}-${passage.id}`,
      title: `${title ? title + ', ' : ''}Passage ${passage.position}${passage.title ? ', ' + passage.title : ''}`,
      address: wanted ? undefined : `${at}Passage ${passage.position} · RC`,
      questions: pick(passage.questions.map(question => question.number), 'RC'),
    }))
  return groups.filter(group => group.questions.length)
}

function exactly(typed: Address, groups: PickerGroup[]) {
  const named = typed.qnum
    ? groups.flatMap(group => group.questions.filter(question => String(question.number) === typed.qnum).map(question => question.address))
    : typed.passage ? groups.flatMap(group => group.address ?? []) : []
  return named.length === 1 ? named[0] : undefined
}

/** What to show for what has been typed so far. There is always something to pick until the words stop being an address. */
export function pickerView(input: string, tests: FinderAddressTest[]): PickerView {
  if (!tests.length) return { step: 'text' }
  const all = [...tests].sort((a, b) => a.pt - b.pt)
  if (!input.trim()) return { step: 'tests', tests: all }
  const typed = readTypedAddress(input)
  if (!typed) return { step: 'text' }

  const test = all.find(item => String(item.pt) === typed.pt)
  if (!test) {
    const near = all.filter(item => String(item.pt).startsWith(typed.pt))
    return near.length ? { step: 'tests', tests: near } : { step: 'tests', tests: all, missing: `There is no PrepTest ${typed.pt} here.` }
  }
  if (typed.section) {
    const section = test.sections.find(item => String(item.section) === typed.section)
    if (!section) return { step: 'sections', test, missing: `PrepTest ${test.pt} has no Section ${typed.section} here.` }
    const groups = groupsOf(test.pt, section, typed)
    return { step: 'questions', test, section: section.section, groups: groups.length ? groups : groupsOf(test.pt, section, { pt: typed.pt }), exact: exactly(typed, groups) }
  }
  const groups = typed.qnum || typed.passage ? test.sections.flatMap(section => groupsOf(test.pt, section, typed, `Section ${section.section}`)) : []
  return groups.length ? { step: 'questions', test, groups, exact: exactly(typed, groups) } : { step: 'sections', test }
}
