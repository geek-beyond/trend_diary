import * as fc from 'fast-check'
import extractTrimmed from './string'

describe('extractTrimmed', () => {
  describe('正常系', () => {
    it('trimが不要な文字列をそのまま返すこと', () => {
      const result = extractTrimmed('hello world')
      expect(result).toBe('hello world')
    })

    it('空白のみの文字列に対してundefinedを返すこと', () => {
      const result = extractTrimmed('   ')
      expect(result).toBeUndefined()
    })

    it('空文字列に対してundefinedを返すこと', () => {
      const result = extractTrimmed('')
      expect(result).toBeUndefined()
    })

    it('undefinedが渡された場合undefinedを返すこと', () => {
      const result = extractTrimmed(undefined)
      expect(result).toBeUndefined()
    })

    it('前後の半角・全角・タブ・改行をtrimし、中央の空白を保持すること', () => {
      const result = extractTrimmed('\t　 hello   world 　\n')
      expect(result).toBe('hello   world')
    })
  })
})

describe('extractTrimmedの性質', () => {
  it('Unicode文字列を正規化しても内部の文字を変えず、再適用しても結果が変わらないこと', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'grapheme' }), (input) => {
        const result = extractTrimmed(input)
        expect(result ?? '').toBe(input.trim())
        expect(extractTrimmed(result)).toBe(result)
      }),
    )
  })

  it('各種の空白で囲んでも本文を保持すること', () => {
    const whitespace = fc
      .array(fc.constantFrom(' ', '\t', '\n', '\r', '\u00a0', '\u3000', '\ufeff'))
      .map((chars) => chars.join(''))
    fc.assert(
      fc.property(
        whitespace,
        fc.string({ unit: 'grapheme' }),
        whitespace,
        (before, text, after) => {
          expect(extractTrimmed(`${before}x${text}x${after}`)).toBe(`x${text}x`)
        },
      ),
    )
  })
})
