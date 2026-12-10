// Backup comparison and restore preparation (admin brief §27): restoring may
// re-add or revert rows, never delete, and must not write computed columns.
import { describe, expect, it } from 'vitest'
import {
  BACKUP_FORMAT,
  BACKUP_TABLES,
  diffTable,
  sameRow,
  validateBackup,
  writableRow,
} from './backup'

describe('comparing a backup with current data', () => {
  const backup = [
    { id: '1', name_ar: 'أ', updated_at: '2026-01-01' },
    { id: '2', name_ar: 'ب', updated_at: '2026-01-01' },
    { id: '3', name_ar: 'ج', updated_at: '2026-01-01' },
  ]
  const current = [
    { id: '1', name_ar: 'أ', updated_at: '2026-06-01' }, // only touched
    { id: '2', name_ar: 'ب2', updated_at: '2026-06-01' }, // changed
    { id: '4', name_ar: 'د', updated_at: '2026-06-01' }, // added since
  ]
  const d = diffTable('players', backup, current)
  it('finds rows deleted since the backup', () => {
    expect(d.missing.map((r) => r.id)).toEqual(['3'])
  })
  it('finds changed rows, ignoring a new updated_at alone', () => {
    expect(d.changed.map((c) => c.backup.id)).toEqual(['2'])
    expect(d.same).toBe(1)
  })
  it('counts rows added since, which restore never touches', () => {
    expect(d.added).toBe(1)
  })
  it('uses code as the key for countries', () => {
    const c = diffTable('countries', [{ code: 'BH', name_ar: 'البحرين' }], [])
    expect(c.missing).toHaveLength(1)
  })
})

describe('row equality', () => {
  it('ignores key order inside JSON values and the computed name column', () => {
    expect(
      sameRow(
        { id: '1', meta: { a: 1, b: 2 }, name_ar_normalized: 'x' },
        { id: '1', meta: { b: 2, a: 1 }, name_ar_normalized: 'y' },
      ),
    ).toBe(true)
  })
  it('treats a missing field and null as the same', () => {
    expect(sameRow({ id: '1', notes: null }, { id: '1' })).toBe(true)
    expect(sameRow({ id: '1', notes: 'x' }, { id: '1' })).toBe(false)
  })
})

describe('rows written back', () => {
  it('drop computed and volatile columns, and columns the table no longer has', () => {
    expect(
      writableRow(
        {
          id: '1',
          name_ar: 'أ',
          name_ar_normalized: 'ا',
          updated_at: 't',
          old: 1,
        },
        new Set(['id', 'name_ar', 'name_ar_normalized', 'updated_at']),
      ),
    ).toEqual({ id: '1', name_ar: 'أ' })
  })
})

describe('backup file validation', () => {
  const ok = {
    format: BACKUP_FORMAT,
    version: 1,
    created_at: '2026-12-10T00:00:00Z',
    counts: {},
    tables: { players: [{ id: '1' }] },
  }
  it('accepts a well-formed backup', () => {
    expect(validateBackup(ok)).toBeNull()
  })
  it('rejects other files, unknown tables and rows without a key', () => {
    expect(validateBackup({ hello: 1 })).not.toBeNull()
    expect(validateBackup({ ...ok, tables: { profiles: [] } })).not.toBeNull()
    expect(
      validateBackup({ ...ok, tables: { players: [{ name_ar: 'x' }] } }),
    ).not.toBeNull()
  })
  it('never includes user accounts, drafts or the change history', () => {
    for (const t of ['profiles', 'match_drafts', 'audit_log'])
      expect((BACKUP_TABLES as readonly string[]).includes(t)).toBe(false)
  })
})
