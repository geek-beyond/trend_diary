import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { maskQueryParams } from './mask'

describe('maskQueryParams', () => {
  it.each([
    {
      name: 'メール・表示名・空文字列をマスクし、数値・真偽値・nullを残す',
      input: ['user@example.com', '表示名', '', 123, 2n, true, false, null],
      expected: ['***', '***', '***', 123, 2n, true, false, null],
    },
    { name: '空配列を空配列のまま返す', input: [], expected: [] },
    {
      name: 'ネストされた配列内の文字列も再帰的にマスクする',
      input: [['user@example.com', 123], 'normal-string'],
      expected: [['***', 123], '***'],
    },
  ])('$name', ({ input, expected }) => {
    expect(maskQueryParams(input)).toEqual(expected)
  })
})

describe('クエリパラメータのマスクの性質', () => {
  it('多重配列の文字列をすべて隠し、非文字列と入力配列を保持すること', () => {
    const scalar = fc.oneof(
      fc.string({ unit: 'grapheme' }),
      fc.integer(),
      fc.bigInt(),
      fc.boolean(),
      fc.constant(null),
    )
    const params = fc.array(fc.oneof(scalar, fc.array(fc.oneof(scalar, fc.array(scalar)))))
    fc.assert(
      fc.property(params, (input) => {
        const snapshot = structuredClone(input)
        const result = maskQueryParams(input)
        expect(result.flat(Infinity)).toEqual(
          input.flat(Infinity).map((value) => (typeof value === 'string' ? '***' : value)),
        )
        expect(maskQueryParams(result)).toEqual(result)
        expect(input).toEqual(snapshot)
      }),
    )
  })
})
