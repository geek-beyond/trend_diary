import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LIMIT,
  DEFAULT_MOBILE_LIMIT,
  DEFAULT_PAGE,
  MAX_LIMIT,
  MAX_PAGE,
  MIN_LIMIT,
  offsetPaginationMobileSchema,
  offsetPaginationSchema,
} from './schema'

describe('offsetPaginationSchema', () => {
  const validCases = [
    {
      name: '空入力ならデフォルト値',
      input: {},
      expected: { page: DEFAULT_PAGE, limit: DEFAULT_LIMIT },
    },
    {
      name: '文字列を数値に変換する',
      input: { page: '3', limit: '45' },
      expected: { page: 3, limit: 45 },
    },
  ] as const

  for (const { name, input, expected } of validCases) {
    it(name, () => {
      expect(offsetPaginationSchema.parse(input)).toEqual(expected)
    })
  }

  const invalidCases = [
    {
      name: 'pageが文字列',
      input: { page: 'abc' },
      message: 'Invalid input: expected number, received NaN',
    },
    {
      name: 'limitが文字列',
      input: { limit: 'invalid' },
      message: 'Invalid input: expected number, received NaN',
    },
    { name: 'pageが0', input: { page: 0 }, message: 'Too small: expected number to be >=1' },
    { name: 'pageが小数', input: { page: 1.5 }, message: 'Invalid input: expected int' },
    {
      name: `limitが${MIN_LIMIT}未満`,
      input: { limit: 0 },
      message: `Too small: expected number to be >=${MIN_LIMIT}`,
    },
    {
      name: `limitが${MAX_LIMIT}より大きい`,
      input: { limit: 101 },
      message: `Too big: expected number to be <=${MAX_LIMIT}`,
    },
  ]

  for (const { name, input, message } of invalidCases) {
    it(`${name}ならバリデーションエラー`, () => {
      expect(() => offsetPaginationSchema.parse(input)).toThrow(message)
    })
  }
})

describe('offsetPaginationMobileSchema', () => {
  const validCases = [
    {
      name: '空入力ならデフォルト値',
      input: {},
      expected: { page: DEFAULT_PAGE, limit: DEFAULT_MOBILE_LIMIT },
    },
    {
      name: '文字列を数値に変換する',
      input: { page: '3', limit: '15' },
      expected: { page: 3, limit: 15 },
    },
  ] as const

  for (const { name, input, expected } of validCases) {
    it(name, () => {
      expect(offsetPaginationMobileSchema.parse(input)).toEqual(expected)
    })
  }

  const invalidCases = [
    {
      name: 'limitが文字列',
      input: { limit: 'invalid' },
      message: 'Invalid input: expected number, received NaN',
    },
    {
      name: `limitが${MIN_LIMIT}未満`,
      input: { limit: 0 },
      message: `Too small: expected number to be >=${MIN_LIMIT}`,
    },
    {
      name: `limitが${MAX_LIMIT}より大きい`,
      input: { limit: 101 },
      message: `Too big: expected number to be <=${MAX_LIMIT}`,
    },
  ]

  for (const { name, input, message } of invalidCases) {
    it(`${name}ならバリデーションエラー`, () => {
      expect(() => offsetPaginationMobileSchema.parse(input)).toThrow(message)
    })
  }
})

describe.each([offsetPaginationSchema, offsetPaginationMobileSchema])(
  'ページネーションの性質',
  (schema) => {
    it('範囲内の数値とその文字列表現が同じ結果になること', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: MAX_PAGE }),
          fc.integer({ min: MIN_LIMIT, max: MAX_LIMIT }),
          (page, limit) => {
            expect(schema.parse({ page: String(page), limit: String(limit) })).toEqual({
              page,
              limit,
            })
            expect(schema.parse({ page, limit })).toEqual({ page, limit })
          },
        ),
      )
    })

    it('範囲外のpageとlimitを数値・文字列のどちらでも拒否すること', () => {
      const invalidPage = fc.oneof(fc.integer({ max: 0 }), fc.integer({ min: MAX_PAGE + 1 }))
      const invalidLimit = fc.oneof(
        fc.integer({ max: MIN_LIMIT - 1 }),
        fc.integer({ min: MAX_LIMIT + 1 }),
      )
      fc.assert(
        fc.property(invalidPage, invalidLimit, (page, limit) => {
          for (const input of [
            { page },
            { page: String(page) },
            { limit },
            { limit: String(limit) },
          ]) {
            expect(schema.safeParse(input).success).toBe(false)
          }
        }),
      )
    })
  },
)
