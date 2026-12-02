DROP INDEX `idx_skipped_articles_article_user`;--> statement-breakpoint
CREATE TABLE `__new_active_users` (
	`active_user_id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`email` text NOT NULL,
	`display_name` text,
	`authentication_id` text NOT NULL,
	`created_at` DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` DATETIME NOT NULL,
	`user_id` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE cascade ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_active_users`("active_user_id", "email", "display_name", "authentication_id", "created_at", "updated_at", "user_id") SELECT "active_user_id", "email", "display_name", "authentication_id", "created_at", "updated_at", "user_id" FROM `active_users`;--> statement-breakpoint
-- D1 keeps foreign keys enabled, so rebuilding the parent must preserve its children.
CREATE TABLE `__migration_0005_read_histories` AS SELECT * FROM `read_histories`;--> statement-breakpoint
CREATE TABLE `__migration_0005_skipped_articles` AS SELECT * FROM `skipped_articles`;--> statement-breakpoint
-- A deleted high ID still belongs to AUTOINCREMENT's history.
CREATE TABLE `__migration_0005_active_users_sequence` AS SELECT seq FROM sqlite_sequence WHERE name = 'active_users';--> statement-breakpoint
-- Empty the children explicitly so the same migration also works without foreign key enforcement.
DELETE FROM `read_histories`;--> statement-breakpoint
DELETE FROM `skipped_articles`;--> statement-breakpoint
DROP TABLE `active_users`;--> statement-breakpoint
ALTER TABLE `__new_active_users` RENAME TO `active_users`;--> statement-breakpoint
INSERT INTO `read_histories` (read_history_id, read_at, created_at, article_id, active_user_id)
SELECT read_history_id, read_at, created_at, article_id, active_user_id FROM `__migration_0005_read_histories`;--> statement-breakpoint
INSERT INTO `skipped_articles` (skipped_article_id, created_at, article_id, active_user_id)
SELECT skipped_article_id, created_at, article_id, active_user_id FROM `__migration_0005_skipped_articles`;--> statement-breakpoint
INSERT INTO sqlite_sequence (name, seq)
SELECT 'active_users', seq FROM `__migration_0005_active_users_sequence`
WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'active_users');--> statement-breakpoint
UPDATE sqlite_sequence SET seq = MAX(seq, COALESCE((SELECT seq FROM `__migration_0005_active_users_sequence`), 0))
WHERE name = 'active_users';--> statement-breakpoint
DROP TABLE `__migration_0005_read_histories`;--> statement-breakpoint
DROP TABLE `__migration_0005_skipped_articles`;--> statement-breakpoint
DROP TABLE `__migration_0005_active_users_sequence`;--> statement-breakpoint
CREATE UNIQUE INDEX `active_users_email_key` ON `active_users` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `active_users_authentication_id_key` ON `active_users` (`authentication_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `active_users_user_id_key` ON `active_users` (`user_id`);--> statement-breakpoint
DROP TRIGGER IF EXISTS "active_users_set_updated_at";--> statement-breakpoint
CREATE TRIGGER "active_users_set_updated_at"
AFTER UPDATE ON "active_users"
FOR EACH ROW
WHEN NEW."updated_at" = OLD."updated_at"
BEGIN
  UPDATE "active_users"
  SET "updated_at" = CURRENT_TIMESTAMP
  WHERE "active_user_id" = OLD."active_user_id";
END;
