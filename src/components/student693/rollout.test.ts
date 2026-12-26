import { it, expect, vi } from 'vitest'
import { studentDesignEnabled } from './rollout'

it('enables signed-in students by default in production and respects an explicit rollback', () => {
  try {
    vi.stubEnv('PROD', true)
    vi.stubEnv('VITE_STUDENT_DESIGN', undefined)
    expect(studentDesignEnabled({id:'student'})).toBe(true)
    expect(studentDesignEnabled(null)).toBe(false)
    vi.stubEnv('VITE_STUDENT_DESIGN', 'off')
    expect(studentDesignEnabled({id:'student'})).toBe(false)
    vi.stubEnv('VITE_STUDENT_DESIGN', 'pilot')
    expect(studentDesignEnabled({id:'student'})).toBe(false)
    expect(studentDesignEnabled({id:'student',app_metadata:{student_design:true}})).toBe(true)
  } finally {
    vi.unstubAllEnvs()
  }
})

it('keeps all unselected accounts on the existing app and fails closed for unknown modes', () => {
  const student = {id:'a', user_metadata:{student_design:true}}
  for (const mode of ['pilot','off','',null,'ALL',true]) expect(studentDesignEnabled(student,mode)).toBe(false)
  expect(studentDesignEnabled({id:'b', app_metadata:{student_design:'true'}}, 'pilot')).toBe(false)
  expect(studentDesignEnabled(null,'all')).toBe(false)
  expect(studentDesignEnabled(student,'all')).toBe(true)
  expect(studentDesignEnabled({id:'b', app_metadata:{student_design:true}}, 'pilot')).toBe(true)
})
