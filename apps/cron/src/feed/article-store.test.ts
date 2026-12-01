import type { D1Database } from '@cloudflare/workers-types'
import { articles } from '@trend-diary/datastore/schema'
import type { ArticleMedia } from '@trend-diary/domain/article/media'
import { ARTICLE_MAX_LENGTH } from '@trend-diary/domain/article/schema/article-schema'
import * as fc from 'fast-check'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { FetchEnv } from '../env'
import TEST_ENV from '../test-helper/env'
import { countArticles, testRdb as db } from '../test-helper/rdb'
import { storeArticles } from './article-store'
import type { NormalizedItem } from './config'

function normalizedItem(overrides: Partial<NormalizedItem> = {}): NormalizedItem {
  return {
    title: 'title',
    author: 'author',
    description: 'description',
    url: 'https://example.com/default',
    ...overrides,
  }
}

beforeEach(async () => {
  await db.delete(articles)
})

afterAll(async () => {
  await db.delete(articles)
})

describe('storeArticles', () => {
  describe('正常系', () => {
    // D1のバインドパラメータ上限100・使用率80%・カラム数5から算出されるチャンクサイズは16件。
    const chunkBoundaryCases = [
      { label: 'ちょうどの件数は1回で全件保存する', count: 16 },
      { label: 'を1件超えると複数回に分けて全件保存する', count: 17 },
    ]

    it.each(chunkBoundaryCases)(
      'バインドパラメータ上限から算出したチャンクサイズ$label',
      async ({ count }) => {
        const items = Array.from({ length: count }, (_, i) =>
          normalizedItem({ url: `https://example.com/chunk/${count}/${i}` }),
        )

        const result = await storeArticles('qiita', items, TEST_ENV)

        expect(result.isOk()).toBe(true)
        if (result.isOk()) expect(result.value).toBe(count)
        expect(await countArticles()).toBe(count)
      },
    )
  })

  describe('異常系', () => {
    it('DB呼び出しが失敗した場合はerrを返す', async () => {
      const dbError = new Error('D1 connection error')
      const failingDb: Partial<D1Database> = {
        prepare: () => {
          throw dbError
        },
      }

      const result = await storeArticles('qiita', [normalizedItem()], {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- 外部型の D1Database は多数のプロパティを持つため、prepare のみを実装したモックをアサーションで渡します
        DB: failingDb as D1Database,
        LOG_LEVEL: 'silent',
      })

      expect(result.isErr()).toBe(true)
      if (result.isErr()) expect(result.error.message).toBe(dbError.message)
      expect(await countArticles()).toBe(0)
    })
  })
})

interface ArticleStoreModel {
  saved: Map<string, NormalizedItem & { media: ArticleMedia }>
}

function saveCommand(
  media: ArticleMedia,
  items: NormalizedItem[],
): fc.AsyncCommand<ArticleStoreModel, FetchEnv> {
  return {
    check: () => true,
    async run(model, env) {
      const before = model.saved.size
      for (const item of items) {
        if (!model.saved.has(item.url)) model.saved.set(item.url, { ...item, media })
      }
      const result = await storeArticles(media, items, env)
      // oxlint-disable-next-line eslint/no-underscore-dangle -- Errもテスト失敗として検出するため、Resultの検証用APIを使います。
      expect(result._unsafeUnwrap()).toBe(model.saved.size - before)
      const rows = await db
        .select({
          media: articles.media,
          title: articles.title,
          author: articles.author,
          description: articles.description,
          url: articles.url,
        })
        .from(articles)
        .orderBy(articles.url)
      expect(rows).toEqual(
        [...model.saved.values()].toSorted((a, b) => (a.url < b.url ? -1 : a.url > b.url ? 1 : 0)),
      )
    },
    toString: () => `save(${media}, ${JSON.stringify(items)})`,
  }
}

function textAtLengthBoundary(max: number) {
  return fc.tuple(
    fc.constantFrom('a', 'あ', '😀', '𠮷'),
    fc.integer({ min: max - 1, max: max + 1 }),
  )
}

describe('記事保存の状態遷移', () => {
  it('空・重複・複数バッチの保存を繰り返してもURLごとの初回データと挿入件数がモデルと一致すること', async () => {
    const item = fc.record({
      title: fc.string({ unit: 'grapheme', maxLength: 10 }),
      author: fc.string({ unit: 'grapheme', maxLength: 5 }),
      description: fc.string({ unit: 'grapheme', maxLength: 20 }),
      url: fc.integer({ min: 0, max: 24 }).map((id) => `https://example.com/model/${id}`),
    })
    const command = fc
      .tuple(
        fc.constantFrom<ArticleMedia>('qiita', 'zenn', 'hatena'),
        fc.array(item, { maxLength: 40 }),
      )
      .map(([media, items]) => saveCommand(media, items))
    await fc.assert(
      fc.asyncProperty(fc.commands([command], { maxCommands: 8 }), async (commands) => {
        // fast-checkの試行・縮小ごとにDBを初期化し、前の反例探索の結果を引き継がないため。
        await db.delete(articles)
        await fc.asyncModelRun(() => ({ model: { saved: new Map() }, real: TEST_ENV }), commands)
      }),
      {
        numRuns: 20,
        examples: [
          [
            [
              saveCommand(
                'qiita',
                Array.from({ length: 33 }, (_, id) =>
                  normalizedItem({ url: `https://example.com/model/${id}` }),
                ),
              ),
              saveCommand('zenn', [
                normalizedItem({ title: '更新候補', url: 'https://example.com/model/0' }),
              ]),
              saveCommand('hatena', []),
            ],
          ],
        ],
      },
    )
  })

  it('各フィールドを上限前後のコードポイント数で切り詰め、サロゲートペアを壊さないこと', async () => {
    await fc.assert(
      fc.asyncProperty(
        textAtLengthBoundary(ARTICLE_MAX_LENGTH.title),
        textAtLengthBoundary(ARTICLE_MAX_LENGTH.author),
        textAtLengthBoundary(ARTICLE_MAX_LENGTH.description),
        textAtLengthBoundary(ARTICLE_MAX_LENGTH.url),
        async (
          [title, titleLength],
          [author, authorLength],
          [description, descriptionLength],
          [url, urlLength],
        ) => {
          await db.delete(articles)
          const prefix = 'https://example.com/'
          const item = normalizedItem({
            title: title.repeat(titleLength),
            author: author.repeat(authorLength),
            description: description.repeat(descriptionLength),
            url: prefix + url.repeat(urlLength - prefix.length),
          })
          const result = await storeArticles('qiita', [item], TEST_ENV)
          // oxlint-disable-next-line eslint/no-underscore-dangle -- Errもテスト失敗として検出するため、Resultの検証用APIを使います。
          expect(result._unsafeUnwrap()).toBe(1)
          const [row] = await db.select().from(articles)
          expect(row).toMatchObject({
            title: title.repeat(Math.min(titleLength, ARTICLE_MAX_LENGTH.title)),
            author: author.repeat(Math.min(authorLength, ARTICLE_MAX_LENGTH.author)),
            description: description.repeat(
              Math.min(descriptionLength, ARTICLE_MAX_LENGTH.description),
            ),
            url: prefix + url.repeat(Math.min(urlLength, ARTICLE_MAX_LENGTH.url) - prefix.length),
          })
        },
      ),
      { numRuns: 20 },
    )
  })
})
