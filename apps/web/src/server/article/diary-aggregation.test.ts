import { readHistories, skippedArticles } from '@trend-diary/datastore/schema'
import { sql } from 'drizzle-orm'
import * as fc from 'fast-check'
import { type ArticleFixture, PBT_MEDIA, withArticleFixture } from '@/test/helper/article-pbt'
import { testRdb as db } from '@/test/helper/rdb'

const DATES = ['2026-03-06', '2026-03-07', '2026-03-08']

interface DiaryEvent {
  user: number
  article: number
  at: Date
  format: 'iso' | 'sql' | 'epoch'
}

interface StoredRead extends DiaryEvent {
  id: number
}

function storedTimestamp(event: DiaryEvent) {
  if (event.format === 'epoch') return event.at.getTime()
  if (event.format === 'sql') return event.at.toISOString().slice(0, 19).replace('T', ' ')
  return event.at.toISOString()
}

function jstDay(event: DiaryEvent) {
  return new Date(event.at.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

async function seedEvents(fixture: ArticleFixture, reads: DiaryEvent[], skips: DiaryEvent[]) {
  const storedReads: StoredRead[] = []
  for (const event of reads) {
    const [row] = await db
      .insert(readHistories)
      .values({
        activeUserId: fixture.users[event.user].activeUserId,
        articleId: fixture.articles[event.article].articleId,
        readAt: sql`${storedTimestamp(event)}`,
      })
      .returning({ id: readHistories.readHistoryId })
    storedReads.push({ ...event, id: row.id })
  }
  for (const event of skips) {
    await db.insert(skippedArticles).values({
      activeUserId: fixture.users[event.user].activeUserId,
      articleId: fixture.articles[event.article].articleId,
      createdAt: sql`${storedTimestamp(event)}`,
    })
  }
  return storedReads
}

function aggregateDay(
  fixture: ArticleFixture,
  reads: DiaryEvent[],
  skips: DiaryEvent[],
  user: number,
  date: string,
) {
  const sources = PBT_MEDIA.map((media) => ({
    media,
    read: reads.filter(
      (event) =>
        event.user === user &&
        jstDay(event) === date &&
        fixture.articles[event.article].media === media,
    ).length,
    skip: skips.filter(
      (event) =>
        event.user === user &&
        jstDay(event) === date &&
        fixture.articles[event.article].media === media,
    ).length,
  }))
  return {
    date,
    summary: {
      read: sources.reduce((sum, source) => sum + source.read, 0),
      skip: sources.reduce((sum, source) => sum + source.skip, 0),
    },
    sources,
  }
}

async function assertDiary(
  fixture: ArticleFixture,
  reads: StoredRead[],
  skips: DiaryEvent[],
  page: number,
  limit: number,
) {
  for (const [user, row] of fixture.users.entries()) {
    const userId = BigInt(row.activeUserId)
    const expected = DATES.map((date) => aggregateDay(fixture, reads, skips, user, date))
    const rangeResult = await fixture.useCase.getDailyDiaryRange(userId, DATES[0], DATES[2])
    // oxlint-disable-next-line eslint/no-underscore-dangle -- Errも失敗として検出するため、Resultの検証用APIを使います。
    expect(rangeResult._unsafeUnwrap()).toEqual(expected)
    for (const day of expected) {
      const dailyResult = await fixture.useCase.getDailyDiary(userId, day.date, page, limit)
      // oxlint-disable-next-line eslint/no-underscore-dangle -- Errも失敗として検出するため、Resultの検証用APIを使います。
      const daily = dailyResult._unsafeUnwrap()
      expect({ date: daily.date, summary: daily.summary, sources: daily.sources }).toEqual(day)
      const ordered = reads
        .filter((event) => event.user === user && jstDay(event) === day.date)
        .toSorted(
          (a, b) =>
            Math.floor(b.at.getTime() / 1000) - Math.floor(a.at.getTime() / 1000) || b.id - a.id,
        )
      expect(daily.reads.data.map((item) => item.readHistoryId)).toEqual(
        ordered.slice((page - 1) * limit, page * limit).map((event) => BigInt(event.id)),
      )
      expect(daily.reads).toMatchObject({
        total: ordered.length,
        page,
        limit,
        totalPages: Math.ceil(ordered.length / limit),
        hasNext: page < Math.ceil(ordered.length / limit),
        hasPrev: page > 1,
      })
    }
  }
}

describe('日記のSQL集計の性質', () => {
  it('任意の閲覧・スキップ履歴から日別・媒体別・ユーザー別の集計と閲覧履歴のページが参照モデルに一致すること', async () => {
    const at = fc
      .oneof(
        fc.date({
          min: new Date('2026-03-05T14:59:59Z'),
          max: new Date('2026-03-09T15:00:00Z'),
          noInvalidDate: true,
        }),
        fc.constantFrom(
          new Date('2026-03-05T14:59:59Z'),
          new Date('2026-03-05T15:00:00Z'),
          new Date('2026-03-08T14:59:59Z'),
          new Date('2026-03-08T15:00:00Z'),
        ),
      )
      .map((date) => new Date(Math.floor(date.getTime() / 1000) * 1000))
    const event = fc.record({
      user: fc.integer({ min: 0, max: 1 }),
      article: fc.integer({ min: 0, max: 5 }),
      at,
      format: fc.constantFrom<DiaryEvent['format']>('iso', 'sql', 'epoch'),
    })
    await fc.assert(
      fc.asyncProperty(
        fc.array(event, { maxLength: 30 }),
        fc.uniqueArray(event, {
          maxLength: 12,
          selector: (item) => `${item.user}:${item.article}`,
        }),
        fc.integer({ min: 1, max: 3 }),
        fc.integer({ min: 1, max: 7 }),
        async (reads, skips, page, limit) => {
          await withArticleFixture(async (fixture) => {
            const storedReads = await seedEvents(fixture, reads, skips)
            await assertDiary(fixture, storedReads, skips, page, limit)
          })
        },
      ),
      {
        numRuns: 25,
        examples: [
          [
            [
              { user: 0, article: 0, at: new Date('2026-03-05T14:59:59Z'), format: 'iso' },
              { user: 0, article: 0, at: new Date('2026-03-05T15:00:00Z'), format: 'epoch' },
              { user: 0, article: 0, at: new Date('2026-03-05T15:00:00Z'), format: 'sql' },
              { user: 1, article: 1, at: new Date('2026-03-05T15:00:00Z'), format: 'iso' },
              { user: 0, article: 2, at: new Date('2026-03-08T14:59:59Z'), format: 'sql' },
              { user: 0, article: 2, at: new Date('2026-03-08T15:00:00Z'), format: 'epoch' },
            ],
            [{ user: 0, article: 3, at: new Date('2026-03-07T15:00:00Z'), format: 'sql' }],
            1,
            1,
          ],
          [[], [], 1, 1],
        ],
      },
    )
  }, 30000)
})
