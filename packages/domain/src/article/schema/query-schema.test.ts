import * as fc from 'fast-check'
import { articleQuerySchema } from './query-schema'

describe('記事検索スキーマ', () => {
  it('有効な記事検索パラメータを保持し、mediaとページ既定値を正規化すること', () => {
    const input = {
      title: 'テスト記事',
      author: 'テスト著者',
      media: 'qiita',
      from: '2024-01-01',
      to: '2024-01-31',
      readStatus: false,
    }
    expect(articleQuerySchema.parse(input)).toEqual({
      ...input,
      media: ['qiita'],
      page: 1,
      limit: 20,
    })
  })

  it('空のオブジェクトを受け入れること', () => {
    expect(() => {
      articleQuerySchema.parse({})
    }).not.toThrow()
  })

  describe('title のバリデーション', () => {
    it('有効な文字列のtitleを受け入れること', () => {
      expect(() => {
        articleQuerySchema.parse({
          title: 'テスト記事タイトル',
        })
      }).not.toThrow()
    })

    it('空文字列のtitleを受け入れること', () => {
      expect(() => {
        articleQuerySchema.parse({
          title: '',
        })
      }).not.toThrow()
    })

    it('文字列以外のtitleを拒否すること', () => {
      expect(() => {
        articleQuerySchema.parse({
          title: 123,
        })
      }).toThrow()
    })
  })

  describe('author のバリデーション', () => {
    it('有効な文字列のauthorを受け入れること', () => {
      expect(() => {
        articleQuerySchema.parse({
          author: 'テスト著者',
        })
      }).not.toThrow()
    })

    it('空文字列のauthorを受け入れること', () => {
      expect(() => {
        articleQuerySchema.parse({
          author: '',
        })
      }).not.toThrow()
    })

    it('文字列以外のauthorを拒否すること', () => {
      expect(() => {
        articleQuerySchema.parse({
          author: 123,
        })
      }).toThrow()
    })
  })

  describe('media のバリデーション', () => {
    it('有効な単一media値を受け入れ、配列へ正規化すること', () => {
      expect(articleQuerySchema.parse({ media: 'qiita' }).media).toEqual(['qiita'])
      expect(articleQuerySchema.parse({ media: 'zenn' }).media).toEqual(['zenn'])
      expect(articleQuerySchema.parse({ media: 'hatena' }).media).toEqual(['hatena'])
    })

    it('配列形式の複数media値を受け入れること', () => {
      expect(articleQuerySchema.parse({ media: ['qiita', 'hatena'] }).media).toEqual([
        'qiita',
        'hatena',
      ])
      expect(articleQuerySchema.parse({ media: ['qiita', 'zenn', 'hatena'] }).media).toEqual([
        'qiita',
        'zenn',
        'hatena',
      ])
    })

    it('空文字のmediaは未指定として扱うこと', () => {
      expect(articleQuerySchema.parse({ media: '' }).media).toBeUndefined()
      expect(articleQuerySchema.parse({ media: null }).media).toBeUndefined()
      expect(articleQuerySchema.parse({ media: undefined }).media).toBeUndefined()
    })

    it('重複したmedia値を除去すること', () => {
      expect(articleQuerySchema.parse({ media: ['qiita', 'zenn', 'qiita'] }).media).toEqual([
        'qiita',
        'zenn',
      ])
    })

    it('カンマ区切り文字列は分割せず単一値として扱い、無効なら拒否すること', () => {
      // 繰り返しクエリに統一したため "qiita,zenn" は 1 つの値として enum 検証され弾かれる
      expect(() => {
        articleQuerySchema.parse({ media: 'qiita,zenn' })
      }).toThrow()
    })

    it('無効なmedia値を拒否すること', () => {
      expect(() => {
        articleQuerySchema.parse({
          media: 'invalid',
        })
      }).toThrow()

      expect(() => {
        articleQuerySchema.parse({
          media: 'note',
        })
      }).toThrow()

      expect(() => {
        articleQuerySchema.parse({
          media: ['qiita', 'invalid'],
        })
      }).toThrow()
    })
  })

  describe('readStatus のバリデーション', () => {
    it('有効なreadStatus値を受け入れること', () => {
      expect(() => {
        articleQuerySchema.parse({
          readStatus: false,
        })
      }).not.toThrow()

      expect(() => {
        articleQuerySchema.parse({
          readStatus: true,
        })
      }).not.toThrow()
    })

    it('無効なreadStatus値を拒否すること', () => {
      expect(() => {
        articleQuerySchema.parse({
          readStatus: '2',
        })
      }).toThrow()

      expect(() => {
        articleQuerySchema.parse({
          readStatus: 'true',
        })
      }).toThrow()

      expect(() => {
        articleQuerySchema.parse({
          readStatus: 0,
        })
      }).toThrow()
    })
  })

  describe('from のバリデーション', () => {
    it('有効な日付形式を受け入れること', () => {
      expect(() => {
        articleQuerySchema.parse({
          from: '2024-01-01',
        })
      }).not.toThrow()

      expect(() => {
        articleQuerySchema.parse({
          from: '2023-12-31',
        })
      }).not.toThrow()
    })

    it('無効な日付形式を拒否すること', () => {
      expect(() => {
        articleQuerySchema.parse({
          from: '2024/01/01',
        })
      }).toThrow()

      expect(() => {
        articleQuerySchema.parse({
          from: '24-01-01',
        })
      }).toThrow()

      expect(() => {
        articleQuerySchema.parse({
          from: '2024-1-1',
        })
      }).toThrow()

      expect(() => {
        articleQuerySchema.parse({
          from: 'prefix2024-01-01',
        })
      }).toThrow()
    })
  })

  describe('to のバリデーション', () => {
    it('有効な日付形式を受け入れること', () => {
      expect(() => {
        articleQuerySchema.parse({
          to: '2024-01-01',
        })
      }).not.toThrow()

      expect(() => {
        articleQuerySchema.parse({
          to: '2023-12-31',
        })
      }).not.toThrow()
    })

    it('無効な日付形式を拒否すること', () => {
      expect(() => {
        articleQuerySchema.parse({
          to: '2024/01/01',
        })
      }).toThrow()

      expect(() => {
        articleQuerySchema.parse({
          to: '24-01-01',
        })
      }).toThrow()

      expect(() => {
        articleQuerySchema.parse({
          to: '2024-1-1',
        })
      }).toThrow()

      expect(() => {
        articleQuerySchema.parse({
          to: '2024-01-01suffix',
        })
      }).toThrow()
    })
  })

  describe('複合パラメータのバリデーション', () => {
    it('複数の有効なパラメータの組み合わせを受け入れること', () => {
      expect(() => {
        articleQuerySchema.parse({
          title: 'React入門',
          media: 'qiita',
          readStatus: false,
        })
      }).not.toThrow()
    })

    it('一部が無効なパラメータの組み合わせを拒否すること', () => {
      expect(() => {
        articleQuerySchema.parse({
          title: 'React入門',
          media: 'invalid',
          readStatus: false,
        })
      }).toThrow()
    })

    it('from と to の組み合わせを受け入れること', () => {
      expect(() => {
        articleQuerySchema.parse({
          from: '2024-01-01',
          to: '2024-01-31',
        })
      }).not.toThrow()
    })

    it('from のみを受け入れること', () => {
      expect(() => {
        articleQuerySchema.parse({
          from: '2024-01-01',
        })
      }).not.toThrow()
    })

    it('to のみを受け入れること', () => {
      expect(() => {
        articleQuerySchema.parse({
          to: '2024-01-31',
        })
      }).not.toThrow()
    })

    it('from が to より後の日付の場合を拒否すること', () => {
      expect(() => {
        articleQuerySchema.parse({
          from: '2024-01-31',
          to: '2024-01-01',
        })
      }).toThrow()
    })

    it('from と to が同じ日付の場合を受け入れること', () => {
      expect(() => {
        articleQuerySchema.parse({
          from: '2024-01-01',
          to: '2024-01-01',
        })
      }).not.toThrow()
    })
  })
})

describe('記事検索条件の性質', () => {
  it('媒体の重複・空文字を除去しても初出順を保持し、再適用しても変わらないこと', () => {
    const media = fc.array(fc.constantFrom('qiita', 'zenn', 'hatena', ''))
    fc.assert(
      fc.property(media, (input) => {
        const result = articleQuerySchema.parse({ media: input })
        const expected = input.filter(
          (value, index) => value !== '' && input.indexOf(value) === index,
        )
        expect(result.media ?? []).toEqual(expected)
        expect(articleQuerySchema.parse(result)).toEqual(result)
      }),
    )
  })

  it('有効な媒体に未知の媒体が混ざれば全体を拒否すること', () => {
    const unknownMedia = fc
      .string({ unit: 'grapheme' })
      .filter((value) => !['', 'qiita', 'zenn', 'hatena'].includes(value))
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom('qiita', 'zenn', 'hatena')),
        unknownMedia,
        (media, invalid) => {
          expect(articleQuerySchema.safeParse({ media: [...media, invalid] }).success).toBe(false)
        },
      ),
    )
  })

  it('日付範囲は開始日が終了日以下の場合に限り受理すること', () => {
    const day = fc
      .date({ min: new Date('2000-01-01'), max: new Date('2099-12-31'), noInvalidDate: true })
      .map((date) => date.toISOString().slice(0, 10))
    fc.assert(
      fc.property(day, day, (from, to) => {
        expect(articleQuerySchema.safeParse({ from, to }).success).toBe(from <= to)
      }),
    )
  })
})
