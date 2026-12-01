import * as fc from 'fast-check'
import { resolveLoginRedirectTarget } from './redirect-target'

describe('resolveLoginRedirectTarget', () => {
  describe('正常系', () => {
    it.each([
      { outline: '単純なパス', input: '/diary', expected: '/diary' },
      { outline: 'クエリパラメータ付きのパス', input: '/diary?page=2', expected: '/diary?page=2' },
      {
        outline: 'ハッシュ付きのパス',
        input: '/settings#security',
        expected: '/settings#security',
      },
    ])('$outlineはそのまま返す', ({ input, expected }) => {
      expect(resolveLoginRedirectTarget(input)).toBe(expected)
    })
  })

  describe('準正常系', () => {
    it.each([
      { outline: 'undefined', input: undefined },
      { outline: 'null', input: null },
      { outline: '空文字', input: '' },
      { outline: 'スキーム付きの外部URL', input: 'https://evil.example.com' },
      { outline: '不正なホストのプロトコル相対URL', input: '//[invalid' },
      { outline: 'プロトコル相対URL', input: '//evil.example.com' },
      { outline: 'バックスラッシュ始まりのURL', input: '/\\evil.example.com' },
      { outline: 'スラッシュから始まらない相対パス', input: 'diary' },
      { outline: 'タブを挟んだプロトコル相対URL', input: '/\t//evil.example.com' },
      { outline: '改行を挟んだプロトコル相対URL', input: '/\n//evil.example.com' },
      { outline: 'ログイン画面自身', input: '/login' },
      { outline: 'クエリ付きのログイン画面自身', input: '/login?foo=bar' },
      { outline: '新規登録画面', input: '/signup' },
      { outline: '正規化後に外部ホストになるパス', input: '/.//a.aa' },
    ])('$outlineはundefinedを返す', ({ input }) => {
      expect(resolveLoginRedirectTarget(input)).toBeUndefined()
    })
  })
})

describe('リダイレクト先の安全性', () => {
  it('返却したパスを再解決しても同一オリジンであり、再検証しても変わらないこと', () => {
    const urlCharacters = fc
      .array(fc.constantFrom('/', '\\', '.', '%2e', '%2f', '\t', '\n', 'a', ':', '?', '#'))
      .map((parts) => `/${parts.join('')}`)
    fc.assert(
      fc.property(fc.oneof(fc.string({ unit: 'grapheme' }), urlCharacters), (input) => {
        const result = resolveLoginRedirectTarget(input)
        if (result === undefined) return
        expect(new URL(result, 'https://app.example').origin).toBe('https://app.example')
        expect(resolveLoginRedirectTarget(result)).toBe(result)
      }),
    )
  })

  it('ドットセグメントの解消でプロトコル相対URLになる入力を拒否すること', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('.', '%2e', '%2E', 'a/..', 'a/%2e%2e'),
        fc.domain(),
        (prefix, host) => {
          expect(resolveLoginRedirectTarget(`/${prefix}//${host}`)).toBeUndefined()
        },
      ),
    )
  })

  it('内部パスのクエリとハッシュを保持すること', () => {
    fc.assert(
      fc.property(
        fc.string({ unit: 'grapheme' }),
        fc.string({ unit: 'grapheme' }),
        (query, hash) => {
          const path = `/diary?q=${encodeURIComponent(query)}#${encodeURIComponent(hash)}`
          const result = resolveLoginRedirectTarget(path)
          expect(result).toBeDefined()
          const url = new URL(result ?? '', 'https://app.example')
          expect(url.pathname).toBe('/diary')
          expect(url.searchParams.get('q')).toBe(query)
          expect(decodeURIComponent(url.hash.slice(1))).toBe(hash)
        },
      ),
      { examples: [["'", '']] },
    )
  })
})
