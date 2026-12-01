import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { FEED_CONFIGS, normalizedItemSchema } from './config'

describe('normalizedItemSchema', () => {
  it('必須テキストの前後の空白を取り除く', () => {
    const result = normalizedItemSchema.parse({
      title: ' タイトル ',
      author: ' 著者 ',
      description: null,
      url: ' https://example.com/article ',
    })

    expect(result).toEqual({
      title: 'タイトル',
      author: '著者',
      description: '',
      url: 'https://example.com/article',
    })
  })

  it('必須テキストが空白だけなら不正として扱う', () => {
    const result = normalizedItemSchema.safeParse({
      title: '   ',
      author: '著者',
      description: '本文',
      url: 'https://example.com/article',
    })

    expect(result.success).toBe(false)
  })
})

describe('フィード正規化の性質', () => {
  it('必須文字列の前後の空白を除去し、任意の本文を変更しないこと', () => {
    fc.assert(
      fc.property(
        fc.string({ unit: 'grapheme' }),
        fc.string({ unit: 'grapheme' }),
        (text, description) => {
          const required = `x${text}x`
          expect(
            normalizedItemSchema.parse({
              title: ` \t${required}\n`,
              author: required,
              url: required,
              description,
            }),
          ).toEqual({ title: required, author: required, url: required, description })
        },
      ),
    )
  })

  it('はてなの本文は最初の空白以外の候補を採用すること', () => {
    const candidate = fc.option(
      fc.oneof(fc.constantFrom('', ' ', '\t\n', '\u3000'), fc.string({ unit: 'grapheme' })),
      { nil: undefined },
    )
    fc.assert(
      fc.property(candidate, candidate, candidate, (content, encoded, snippet) => {
        const result = FEED_CONFIGS.hatena.mapItem({
          title: '記事',
          link: 'https://example.com',
          content,
          'content:encoded': encoded,
          contentSnippet: snippet,
        })
        const expected = [content, encoded, snippet].find(
          (value) => value !== undefined && /\S/u.test(value),
        )
        expect(result.description).toBe(expected?.trim() ?? '')
      }),
    )
  })
})
