import { fileURLToPath } from 'node:url'
import { readD1Migrations } from '@cloudflare/vitest-plugin'
import type { D1Database } from '@cloudflare/workers-types'
import { describe, expect, it, onTestFinished } from 'vitest'
import { getPlatformProxy } from 'wrangler'

const migrations = await readD1Migrations(
  fileURLToPath(new URL('../../../../../packages/datastore/migrations', import.meta.url)),
)

async function apply(db: D1Database, selected: typeof migrations) {
  for (const migration of selected) {
    await db.batch(migration.queries.map((query) => db.prepare(query)))
  }
}

async function database(through = 4) {
  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    configPath: fileURLToPath(new URL('../../../wrangler.toml', import.meta.url)),
    persist: false,
  })
  onTestFinished(() => proxy.dispose())
  await apply(proxy.env.DB, migrations.slice(0, through))
  return proxy.env.DB
}

const seed = [
  'INSERT INTO users(user_id) VALUES(1)',
  "INSERT INTO active_users(active_user_id,email,authentication_id,updated_at,user_id) VALUES(1,'migration@example.invalid','migration-user','2000-01-01 00:00:00',1)",
  "INSERT INTO articles(article_id,media,title,author,description,url) VALUES(1,'migration','title','author','description','https://example.invalid/article')",
  "INSERT INTO read_histories(read_history_id,read_at,created_at,article_id,active_user_id) VALUES(1,1704067200000,'2001-01-01 00:00:00',1,1)",
]
const skipped =
  'INSERT INTO skipped_articles(skipped_article_id,created_at,article_id,active_user_id) VALUES(1,1704067200000,1,1)'

async function rows(db: D1Database, table: string) {
  return (await db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()).results
}

describe('0005 active_usersの再構築', () => {
  describe('正常系', () => {
    it.each([
      { timing: '0004より前', through: 3, skippedInserts: [], skippedCount: 0 },
      { timing: '0004適用後', through: 4, skippedInserts: [skipped], skippedCount: 1 },
    ])(
      '$timingのデータを保持し、生成列・更新トリガー・CASCADEも維持する',
      async ({ through, skippedInserts, skippedCount }) => {
        const db = await database(through)
        await db.batch([...seed, ...skippedInserts].map((sql) => db.prepare(sql)))
        const before = await rows(db, 'read_histories')
        const activeBefore = await rows(db, 'active_users')

        await apply(db, migrations.slice(through, 5))

        expect(await rows(db, 'read_histories')).toEqual(before)
        expect(await rows(db, 'active_users')).toEqual(activeBefore)
        expect(await rows(db, 'skipped_articles')).toEqual(
          Array.from({ length: skippedCount }, () => ({
            skipped_article_id: 1,
            created_at: 1704067200000,
            article_id: 1,
            active_user_id: 1,
          })),
        )
        expect(await db.prepare('PRAGMA foreign_key_check').all()).toMatchObject({ results: [] })
        expect(
          await db
            .prepare("SELECT name FROM sqlite_schema WHERE name LIKE '__migration_0005_%'")
            .all(),
        ).toMatchObject({ results: [] })

        await apply(db, migrations.slice(5))
        expect(await db.prepare('SELECT read_at_norm FROM read_histories').all()).toMatchObject({
          results: [{ read_at_norm: '2024-01-01 00:00:00' }],
        })
        await db
          .prepare("UPDATE active_users SET display_name='updated' WHERE active_user_id=1")
          .run()
        expect(
          await db.prepare('SELECT updated_at FROM active_users').first('updated_at'),
        ).not.toBe('2000-01-01 00:00:00')
        await db.prepare('DELETE FROM users WHERE user_id=1').run()
        expect(await rows(db, 'active_users')).toEqual([])
        expect(await rows(db, 'read_histories')).toEqual([])
        expect(await rows(db, 'skipped_articles')).toEqual([])
      },
    )

    it.each([
      { state: '別のactive userが残っていても', initial: seed.slice(0, 2) },
      { state: 'active userが空でも', initial: [] },
    ])('$state削除済みIDを再利用しない', async ({ initial }) => {
      const db = await database()
      await db.batch(
        [
          ...initial,
          'INSERT INTO users(user_id) VALUES(2)',
          "INSERT INTO active_users(active_user_id,email,authentication_id,updated_at,user_id) VALUES(900000,'deleted@example.invalid','deleted','2000-01-01',2)",
          'DELETE FROM active_users WHERE active_user_id=900000',
        ].map((sql) => db.prepare(sql)),
      )
      await apply(db, migrations.slice(4, 5))
      await db
        .prepare(
          "INSERT INTO active_users(email,authentication_id,updated_at,user_id) VALUES('next@example.invalid','next','2000-01-01',2)",
        )
        .run()
      expect(
        await db
          .prepare("SELECT active_user_id FROM active_users WHERE authentication_id='next'")
          .first('active_user_id'),
      ).toBe(900001)
    })
  })

  describe('準正常系', () => {
    it('NOT NULL違反なら履歴・インデックス・元テーブルをすべて保持する', async () => {
      const db = await database()
      await db.batch([...seed, skipped].map((sql) => db.prepare(sql)))
      await db
        .prepare('UPDATE active_users SET authentication_id=NULL WHERE active_user_id=1')
        .run()
      const before = await rows(db, 'read_histories')
      const skippedBefore = await rows(db, 'skipped_articles')
      const activeBefore = await rows(db, 'active_users')

      await expect(apply(db, migrations.slice(4, 5))).rejects.toThrow('NOT NULL')

      expect(await rows(db, 'read_histories')).toEqual(before)
      expect(await rows(db, 'skipped_articles')).toEqual(skippedBefore)
      expect(await rows(db, 'active_users')).toEqual(activeBefore)
      expect(
        await db
          .prepare("SELECT name FROM sqlite_schema WHERE name='idx_skipped_articles_article_user'")
          .all(),
      ).toMatchObject({ results: [{ name: 'idx_skipped_articles_article_user' }] })
      expect(
        await db
          .prepare(
            "SELECT name FROM sqlite_schema WHERE name LIKE '__migration_0005_%' OR name='__new_active_users'",
          )
          .all(),
      ).toMatchObject({ results: [] })
    })
  })
})
