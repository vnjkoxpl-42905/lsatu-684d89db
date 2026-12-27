import { expect, it } from 'vitest'
import { roleKnown, roleReady } from './role'

it('knows a role only once it is read, for this account', () => {
  const read = { loading: false, resolved: true, resolvedFor: 'a' }
  expect(roleKnown(read, 'a')).toBe(true)
  expect(roleKnown(read, 'b')).toBe(false)
  expect(roleKnown(read, undefined)).toBe(false)
  expect(roleKnown({ ...read, loading: true }, 'a')).toBe(false)
  expect(roleKnown({ ...read, resolved: false }, 'a')).toBe(false)
})

it('keeps a known role through a failed refresh, but does not call it ready', () => {
  const stale = { loading: false, resolved: true, resolvedFor: 'a', isError: true }
  expect(roleKnown(stale, 'a')).toBe(true)
  expect(roleReady(stale, 'a')).toBe(false)
  expect(roleReady({ ...stale, isError: false }, 'a')).toBe(true)
})
