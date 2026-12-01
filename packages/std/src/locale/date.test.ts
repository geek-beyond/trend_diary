import * as fc from 'fast-check'
import { addJstDays, toJstDate, toJstDateString } from './date'

describe('Common Date Module', () => {
  describe('toJstDateString', () => {
    it('DateをJSTのYYYY-MM-DD形式に変換できること', () => {
      expect(toJstDateString(new Date('2024-01-01T00:00:00Z'))).toBe('2024-01-01')
    })

    // 妥当な Date を渡す契約のため、無効な Date は契約違反として送出する
    it('無効なDateの場合は契約違反として送出すること', () => {
      expect(() => toJstDateString(new Date('invalid-date'))).toThrow('Invalid date')
    })
  })

  describe('toJstDate', () => {
    it('YYYY-MM-DDをJSTのDateとして解釈できること', () => {
      const result = toJstDate('2024-01-01')
      expect(Number.isNaN(result.getTime())).toBe(false)
      expect(result.toISOString()).toBe('2023-12-31T15:00:00.000Z')
    })

    it('不正な日付文字列は無効なDateになること', () => {
      const result = toJstDate('invalid')
      expect(Number.isNaN(result.getTime())).toBe(true)
    })
  })

  describe('addJstDays', () => {
    it('JST基準で日付加算できること', () => {
      expect(addJstDays('2024-01-01', -1)).toBe('2023-12-31')
    })

    // 検証済み・内部生成の文字列を渡す契約のため、不正な文字列は契約違反として送出する
    it('不正な日付文字列の場合は契約違反として送出すること', () => {
      const invalidInput = 'invalid'
      expect(() => addJstDays(invalidInput, 1)).toThrow(`Invalid date string: ${invalidInput}`)
    })
  })
})

describe('JST日付演算の性質', () => {
  it('日付の往復変換と日数の加算・減算で元の暦日に戻ること', () => {
    const date = fc.date({
      min: new Date('1900-01-01T00:00:00Z'),
      max: new Date('2100-12-31T00:00:00Z'),
      noInvalidDate: true,
    })
    fc.assert(
      fc.property(date, fc.integer({ min: -3660, max: 3660 }), (input, days) => {
        const day = input.toISOString().slice(0, 10)
        expect(toJstDateString(toJstDate(day))).toBe(day)
        expect(addJstDays(addJstDays(day, days), -days)).toBe(day)
        expect(toJstDate(addJstDays(day, days)).getTime() - toJstDate(day).getTime()).toBe(
          days * 86400000,
        )
      }),
    )
  })
})
