import { readHistories, skippedArticles } from '@trend-diary/datastore/schema'
import { inArray } from 'drizzle-orm'
import * as fc from 'fast-check'
import {
  type ArticleFixture,
  PBT_ARTICLE_DATE,
  withArticleFixture,
} from '@/test/helper/article-pbt'
import { testRdb as db } from '@/test/helper/rdb'

interface ReadingModel {
  reads: Map<string, number>
  skips: Set<string>
}

type ReadingAction = 'read' | 'unread' | 'skip'

async function assertReadingState(model: ReadingModel, fixture: ArticleFixture) {
  const userIds = fixture.users.map((user) => user.activeUserId)
  const reads = await db
    .select()
    .from(readHistories)
    .where(inArray(readHistories.activeUserId, userIds))
  const skips = await db
    .select()
    .from(skippedArticles)
    .where(inArray(skippedArticles.activeUserId, userIds))
  const actualKey = (row: { activeUserId: number; articleId: number }) =>
    `${fixture.users.findIndex((user) => user.activeUserId === row.activeUserId)}:${fixture.articles.findIndex((article) => article.articleId === row.articleId)}`
  expect(reads.map(actualKey).toSorted()).toEqual(
    [...model.reads].flatMap(([key, count]) => Array.from({ length: count }, () => key)).toSorted(),
  )
  expect(skips.map(actualKey).toSorted()).toEqual([...model.skips].toSorted())
  for (const [userIndex, user] of fixture.users.entries()) {
    const searchResult = await fixture.useCase.searchArticles(
      { page: 1, limit: 100 },
      BigInt(user.activeUserId),
    )
    // oxlint-disable-next-line eslint/no-underscore-dangle -- Errも失敗として検出するため、Resultの検証用APIを使います。
    const search = searchResult._unsafeUnwrap()
    const expectedSearch = fixture.articles
      .flatMap((article, articleIndex) => {
        const key = `${userIndex}:${articleIndex}`
        return model.skips.has(key)
          ? []
          : [{ articleId: BigInt(article.articleId), isRead: model.reads.has(key) }]
      })
      .toReversed()
    expect(search.data.map(({ articleId, isRead }) => ({ articleId, isRead }))).toEqual(
      expectedSearch,
    )
    expect(search.total).toBe(expectedSearch.length)
    const unreadResult = await fixture.useCase.getUnreadDigestionArticles(
      BigInt(user.activeUserId),
      undefined,
      PBT_ARTICLE_DATE,
    )
    // oxlint-disable-next-line eslint/no-underscore-dangle -- Errも失敗として検出するため、Resultの検証用APIを使います。
    const unread = unreadResult._unsafeUnwrap()
    const expectedIds = fixture.articles
      .filter((_, articleIndex) => {
        const key = `${userIndex}:${articleIndex}`
        return !model.reads.has(key) && !model.skips.has(key)
      })
      .map((article) => BigInt(article.articleId))
      .toSorted((a, b) => (a > b ? -1 : 1))
    expect(unread.articles.map((article) => article.articleId)).toEqual(expectedIds)
    expect(unread.total).toBe(expectedIds.length)
  }
}

function readingCommand(
  action: ReadingAction,
  user: number,
  article: number,
): fc.AsyncCommand<ReadingModel, ArticleFixture> {
  return {
    check: () => true,
    async run(model, fixture) {
      const userId = BigInt(fixture.users[user].activeUserId)
      const articleId = BigInt(fixture.articles[article].articleId)
      const key = `${user}:${article}`
      if (action === 'read') {
        const result = await fixture.useCase.createReadHistory(userId, articleId, PBT_ARTICLE_DATE)
        // oxlint-disable-next-line eslint/no-underscore-dangle -- Errも失敗として検出するため、Resultの検証用APIを使います。
        expect(result._unsafeUnwrap()).toMatchObject({ activeUserId: userId, articleId })
        model.reads.set(key, (model.reads.get(key) ?? 0) + 1)
      } else if (action === 'unread') {
        const result = await fixture.useCase.deleteAllReadHistory(userId, articleId)
        // oxlint-disable-next-line eslint/no-underscore-dangle -- Errも失敗として検出するため、Resultの検証用APIを使います。
        expect(result._unsafeUnwrap()).toBeUndefined()
        model.reads.delete(key)
      } else {
        const result = await fixture.useCase.createSkippedArticle(userId, articleId)
        // oxlint-disable-next-line eslint/no-underscore-dangle -- Errも失敗として検出するため、Resultの検証用APIを使います。
        expect(result._unsafeUnwrap()).toMatchObject({ activeUserId: userId, articleId })
        model.skips.add(key)
      }
      await assertReadingState(model, fixture)
    },
    toString: () => `${action}(user=${user}, article=${article})`,
  }
}

describe('既読・未読・スキップの状態遷移', () => {
  it('任意の操作順でも既読件数・スキップの冪等性・未読一覧が一致し、他ユーザーに影響しないこと', async () => {
    const command = fc
      .tuple(
        fc.constantFrom<ReadingAction>('read', 'unread', 'skip'),
        fc.integer({ min: 0, max: 1 }),
        fc.integer({ min: 0, max: 5 }),
      )
      .map(([action, user, article]) => readingCommand(action, user, article))
    await fc.assert(
      fc.asyncProperty(fc.commands([command], { maxCommands: 15 }), async (commands) => {
        await withArticleFixture(async (fixture) => {
          const model: ReadingModel = { reads: new Map(), skips: new Set() }
          await assertReadingState(model, fixture)
          await fc.asyncModelRun(() => ({ model, real: fixture }), commands)
        })
      }),
      {
        numRuns: 20,
        examples: [
          [
            [
              readingCommand('read', 0, 0),
              readingCommand('read', 0, 0),
              readingCommand('read', 1, 0),
              readingCommand('unread', 0, 0),
              readingCommand('skip', 0, 0),
              readingCommand('skip', 0, 0),
              readingCommand('read', 0, 0),
              readingCommand('unread', 0, 0),
              readingCommand('unread', 0, 0),
              readingCommand('skip', 1, 1),
            ],
          ],
        ],
      },
    )
  }, 30000)
})
