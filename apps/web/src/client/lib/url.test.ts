import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { toSafeExternalPath } from './url'

describe('toSafeExternalPath', () => {
  it('http/https URLはExternalPathとして返す', () => {
    expect(toSafeExternalPath('https://example.com/path')).toBe('https://example.com/path')
    expect(toSafeExternalPath('http://example.com/path')).toBe('http://example.com/path')
  })

  it('http/https以外のスキームはnullを返す', () => {
    expect(toSafeExternalPath('javascript:alert(1)')).toBeNull()
    expect(toSafeExternalPath('ftp://example.com/path')).toBeNull()
  })

  it('URLとして不正な文字列はnullを返す', () => {
    expect(toSafeExternalPath('not-a-url')).toBeNull()
    expect(toSafeExternalPath('http://')).toBeNull()
    expect(toSafeExternalPath('https://[invalid')).toBeNull()
  })
})

describe('外部URL検証の性質', () => {
  it('受理した値は常にHTTPまたはHTTPSとして解釈でき、再検証しても変わらないこと', () => {
    const special = fc
      .array(
        fc.constantFrom(
          'http://',
          'https://',
          'javascript:',
          'data:',
          '/',
          '\\',
          '\t',
          '\n',
          '@',
          ':',
          'example.com',
          '%00',
        ),
      )
      .map((parts) => parts.join(''))
    fc.assert(
      fc.property(fc.oneof(fc.string({ unit: 'grapheme' }), special, fc.webUrl()), (input) => {
        const result = toSafeExternalPath(input)
        if (result === null) return
        expect(['http:', 'https:']).toContain(new URL(result).protocol)
        expect(toSafeExternalPath(result)).toBe(result)
      }),
    )
  })

  it('HTTP/HTTPSのホスト・パス・クエリ・ハッシュを変更せず受理すること', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('http', 'https'),
        fc.domain(),
        fc.string({ unit: 'grapheme' }),
        fc.string({ unit: 'grapheme' }),
        (scheme, host, query, hash) => {
          const input = `${scheme}://${host}/article?q=${encodeURIComponent(query)}#${encodeURIComponent(hash)}`
          expect(toSafeExternalPath(input)).toBe(input)
        },
      ),
    )
  })

  it('非HTTPスキーム・相対パス・プロトコル相対URLを拒否すること', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('javascript:', 'data:', 'file:///', 'ftp://', '//', '/'),
        fc.domain(),
        (prefix, host) => {
          expect(toSafeExternalPath(`${prefix}${host}`)).toBeNull()
        },
      ),
    )
  })
})
