import { activeUsers, articles, users } from '@trend-diary/datastore/schema'
import { type Article, createArticleUseCase } from '@trend-diary/domain/article'
import { inArray } from 'drizzle-orm'
import { testRdb as db } from './rdb'

export const PBT_MEDIA: Article['media'][] = ['qiita', 'zenn', 'hatena']
export const PBT_ARTICLE_DATE = new Date('2026-03-07T03:00:00Z')

export async function withArticleFixture(run: (fixture: ArticleFixture) => Promise<void>) {
  const userRows = await db.insert(users).values([{}, {}]).returning()
  const userIds = userRows.map((user) => user.userId)
  const activeUserRows = await db
    .insert(activeUsers)
    .values(
      userIds.map((userId) => ({
        userId,
        email: `pbt-${userId}@example.com`,
        authenticationId: `pbt-${userId}`,
        updatedAt: PBT_ARTICLE_DATE,
      })),
    )
    .returning()
  const articleRows = await db
    .insert(articles)
    .values(
      Array.from({ length: 6 }, (_, index) => ({
        media: PBT_MEDIA[index % PBT_MEDIA.length],
        title: `記事${index}`,
        author: '著者',
        description: '本文',
        url: `https://example.com/pbt/${userIds[0]}/${index}`,
        createdAt: PBT_ARTICLE_DATE,
      })),
    )
    .returning()
  try {
    await run({ users: activeUserRows, articles: articleRows, useCase: createArticleUseCase(db) })
  } finally {
    // 履歴はユーザー削除でカスケード削除し、失敗した試行の状態を縮小時に持ち越さないため。
    await db.delete(activeUsers).where(inArray(activeUsers.userId, userIds))
    await db.delete(users).where(inArray(users.userId, userIds))
    await db.delete(articles).where(
      inArray(
        articles.articleId,
        articleRows.map((article) => article.articleId),
      ),
    )
  }
}

export interface ArticleFixture {
  users: (typeof activeUsers.$inferSelect)[]
  articles: (typeof articles.$inferSelect)[]
  useCase: ReturnType<typeof createArticleUseCase>
}
