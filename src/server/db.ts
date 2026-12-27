import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createSeedState } from '@/core/seed';
import { normalizeForCompare } from '@/core/text';

const CARD_TYPE_CHECK_SQL =
  "CHECK (card_type IN ('basic', 'reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en'))";

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS decks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY,
  deck_id TEXT NOT NULL,
  card_type TEXT NOT NULL DEFAULT 'basic' ${CARD_TYPE_CHECK_SQL},
  term TEXT NOT NULL,
  norm_term TEXT NOT NULL,
  ipa TEXT NOT NULL DEFAULT '',
  pos TEXT NOT NULL DEFAULT '',
  meaning_vi TEXT NOT NULL,
  collocations TEXT NOT NULL DEFAULT '',
  synonyms TEXT NOT NULL DEFAULT '',
  antonyms TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  suspended INTEGER NOT NULL DEFAULT 0 CHECK (suspended IN (0, 1)),
  state TEXT NOT NULL CHECK (state IN ('new', 'learning', 'review', 'relearning')),
  ease_factor REAL NOT NULL CHECK (ease_factor >= 1.3),
  interval_days INTEGER NOT NULL CHECK (interval_days >= 0),
  reps INTEGER NOT NULL CHECK (reps >= 0),
  lapses INTEGER NOT NULL CHECK (lapses >= 0),
  step_index INTEGER NOT NULL CHECK (step_index >= 0),
  due_at INTEGER NOT NULL,
  last_reviewed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_cards_deck_id ON cards(deck_id);
CREATE INDEX IF NOT EXISTS idx_cards_deck_norm ON cards(deck_id, norm_term);
CREATE INDEX IF NOT EXISTS idx_cards_due ON cards(suspended, state, due_at);

CREATE TABLE IF NOT EXISTS review_logs (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL,
  deck_id TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating IN (1, 2, 3, 4)),
  reviewed_at INTEGER NOT NULL,
  day_key TEXT NOT NULL,
  prev_state TEXT NOT NULL CHECK (prev_state IN ('new', 'learning', 'review', 'relearning')),
  prev_ease_factor REAL NOT NULL,
  prev_interval_days INTEGER NOT NULL,
  prev_reps INTEGER NOT NULL,
  prev_lapses INTEGER NOT NULL,
  prev_step_index INTEGER NOT NULL,
  prev_due_at INTEGER NOT NULL,
  prev_last_reviewed_at INTEGER,
  prev_updated_at INTEGER NOT NULL,
  new_state TEXT NOT NULL CHECK (new_state IN ('new', 'learning', 'review', 'relearning')),
  new_interval_days INTEGER NOT NULL,
  FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE,
  FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_logs_day_key ON review_logs(day_key);
CREATE INDEX IF NOT EXISTS idx_logs_reviewed_at ON review_logs(reviewed_at DESC);
CREATE INDEX IF NOT EXISTS idx_logs_card_id ON review_logs(card_id);

CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  daily_new_limit INTEGER NOT NULL DEFAULT 20 CHECK (daily_new_limit BETWEEN 1 AND 500),
  daily_review_limit INTEGER NOT NULL DEFAULT 200 CHECK (daily_review_limit BETWEEN 1 AND 2000),
  accent TEXT NOT NULL DEFAULT 'en-GB' CHECK (accent IN ('en-GB', 'en-US')),
  theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark', 'system')),
  default_study_mode TEXT NOT NULL DEFAULT 'standard' CHECK (default_study_mode IN ('standard', 'reverse')),
  auto_play_audio INTEGER NOT NULL DEFAULT 0 CHECK (auto_play_audio IN (0, 1)),
  speech_rate REAL NOT NULL DEFAULT 1 CHECK (speech_rate IN (0.8, 1, 1.2))
);

INSERT OR IGNORE INTO settings (id) VALUES (1);
`;

export function getDefaultDbPath(): string {
  return path.join(process.cwd(), 'data', 'lexicon.db');
}

export function runInTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error if transaction was already aborted.
    }
    throw err;
  }
}

const LEGACY_DROPPED_CARD_COLUMNS = ['formula', 'example', 'notes', 'definition_en'] as const;

function migrateLegacySchema(db: DatabaseSync): void {
  const cols = db.prepare('PRAGMA table_info(cards)').all() as Array<{ name?: unknown }>;
  const hasCardType = cols.some((col) => col.name === 'card_type');
  if (!hasCardType) {
    db.exec(
      `ALTER TABLE cards ADD COLUMN card_type TEXT NOT NULL DEFAULT 'basic' ${CARD_TYPE_CHECK_SQL};`,
    );
  }
  for (const colName of LEGACY_DROPPED_CARD_COLUMNS) {
    if (cols.some((col) => col.name === colName)) {
      db.exec(`ALTER TABLE cards DROP COLUMN ${colName};`);
    }
  }

  // Rebuild legacy cards tables whose CHECK constraint does not allow MCQ card types.
  // PRAGMA foreign_keys = OFF must run outside BEGIN so DROP TABLE cards never cascades review_logs.
  const cardsMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'cards'")
    .get() as { sql?: unknown } | undefined;
  const needsCardTypeRebuild =
    typeof cardsMeta?.sql === 'string' &&
    (!cardsMeta.sql.includes("'mcq_en_vi'") || !cardsMeta.sql.includes("'mcq_vi_en'"));

  if (needsCardTypeRebuild) {
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      runInTransaction(db, () => {
        db.exec(`
          CREATE TABLE cards_new (
            id TEXT PRIMARY KEY,
            deck_id TEXT NOT NULL,
            card_type TEXT NOT NULL DEFAULT 'basic' ${CARD_TYPE_CHECK_SQL},
            term TEXT NOT NULL,
            norm_term TEXT NOT NULL,
            ipa TEXT NOT NULL DEFAULT '',
            pos TEXT NOT NULL DEFAULT '',
            meaning_vi TEXT NOT NULL,
            collocations TEXT NOT NULL DEFAULT '',
            synonyms TEXT NOT NULL DEFAULT '',
            antonyms TEXT NOT NULL DEFAULT '',
            tags_json TEXT NOT NULL DEFAULT '[]',
            suspended INTEGER NOT NULL DEFAULT 0 CHECK (suspended IN (0, 1)),
            state TEXT NOT NULL CHECK (state IN ('new', 'learning', 'review', 'relearning')),
            ease_factor REAL NOT NULL CHECK (ease_factor >= 1.3),
            interval_days INTEGER NOT NULL CHECK (interval_days >= 0),
            reps INTEGER NOT NULL CHECK (reps >= 0),
            lapses INTEGER NOT NULL CHECK (lapses >= 0),
            step_index INTEGER NOT NULL CHECK (step_index >= 0),
            due_at INTEGER NOT NULL,
            last_reviewed_at INTEGER,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE
          );
          INSERT INTO cards_new (
            id, deck_id, card_type, term, norm_term, ipa, pos, meaning_vi,
            collocations, synonyms, antonyms, tags_json, suspended, state,
            ease_factor, interval_days, reps, lapses, step_index, due_at,
            last_reviewed_at, created_at, updated_at
          )
          SELECT
            id,
            deck_id,
            CASE
              WHEN card_type IN ('basic', 'reverse', 'typed', 'mcq_en_vi', 'mcq_vi_en') THEN card_type
              ELSE 'basic'
            END,
            term, norm_term, ipa, pos, meaning_vi,
            collocations, synonyms, antonyms, tags_json, suspended, state,
            ease_factor, interval_days, reps, lapses, step_index, due_at,
            last_reviewed_at, created_at, updated_at
          FROM cards;
          DROP TABLE cards;
          ALTER TABLE cards_new RENAME TO cards;
          CREATE INDEX IF NOT EXISTS idx_cards_deck_id ON cards(deck_id);
          CREATE INDEX IF NOT EXISTS idx_cards_deck_norm ON cards(deck_id, norm_term);
          CREATE INDEX IF NOT EXISTS idx_cards_due ON cards(suspended, state, due_at);
        `);
        const fkIssues = db.prepare('PRAGMA foreign_key_check').all();
        if (fkIssues.length > 0) {
          throw new Error('SQLite foreign key check failed after cards rebuild.');
        }
      });
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  const settingsMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'settings'")
    .get() as { sql?: unknown } | undefined;
  if (typeof settingsMeta?.sql === 'string' && settingsMeta.sql.toLowerCase().includes('cloze')) {
    runInTransaction(db, () => {
      db.exec(`
        CREATE TABLE settings_new (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          daily_new_limit INTEGER NOT NULL DEFAULT 20 CHECK (daily_new_limit BETWEEN 1 AND 500),
          daily_review_limit INTEGER NOT NULL DEFAULT 200 CHECK (daily_review_limit BETWEEN 1 AND 2000),
          accent TEXT NOT NULL DEFAULT 'en-GB' CHECK (accent IN ('en-GB', 'en-US')),
          theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark', 'system')),
          default_study_mode TEXT NOT NULL DEFAULT 'standard' CHECK (default_study_mode IN ('standard', 'reverse')),
          auto_play_audio INTEGER NOT NULL DEFAULT 0 CHECK (auto_play_audio IN (0, 1)),
          speech_rate REAL NOT NULL DEFAULT 1 CHECK (speech_rate IN (0.8, 1, 1.2))
        );
        INSERT INTO settings_new (id, daily_new_limit, daily_review_limit, accent, theme, default_study_mode)
        SELECT
          id,
          daily_new_limit,
          daily_review_limit,
          accent,
          theme,
          CASE
            WHEN default_study_mode IN ('standard', 'reverse') THEN default_study_mode
            ELSE 'standard'
          END
        FROM settings;
        DROP TABLE settings;
        ALTER TABLE settings_new RENAME TO settings;
        INSERT OR IGNORE INTO settings (id) VALUES (1);
      `);
    });
  }

  const settingsCols = db.prepare('PRAGMA table_info(settings)').all() as Array<{ name?: unknown }>;
  if (!settingsCols.some((col) => col.name === 'auto_play_audio')) {
    db.exec(
      'ALTER TABLE settings ADD COLUMN auto_play_audio INTEGER NOT NULL DEFAULT 0 CHECK (auto_play_audio IN (0, 1));',
    );
  }
  if (!settingsCols.some((col) => col.name === 'speech_rate')) {
    db.exec(
      'ALTER TABLE settings ADD COLUMN speech_rate REAL NOT NULL DEFAULT 1 CHECK (speech_rate IN (0.8, 1, 1.2));',
    );
  }
}

export function openLexiconDatabase(dbPath: string = getDefaultDbPath(), seedNow: number = Date.now()): DatabaseSync {
  const isMemory = dbPath === ':memory:';
  if (!isMemory) {
    mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec('PRAGMA busy_timeout = 5000;');
    if (!isMemory) {
      db.exec('PRAGMA journal_mode = WAL;');
    }
    db.exec(SCHEMA_SQL);
    migrateLegacySchema(db);

    // One-time seed guard: deleting all decks later will NOT resurrect starter decks.
    const metaStmt = db.prepare("SELECT value FROM app_meta WHERE key = 'seeded'");
    const row = metaStmt.get() as { value?: unknown } | undefined;
    if (!row || row.value !== '1') {
      const seed = createSeedState(seedNow);
      runInTransaction(db, () => {
        const checkAgain = db.prepare("SELECT value FROM app_meta WHERE key = 'seeded'").get() as
          | { value?: unknown }
          | undefined;
        if (checkAgain && checkAgain.value === '1') return;

        const insertDeck = db.prepare(
          'INSERT INTO decks (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        );
        for (const deck of seed.decks) {
          insertDeck.run(deck.id, deck.name, deck.description, deck.createdAt, deck.updatedAt);
        }

        const insertCard = db.prepare(`
          INSERT INTO cards (
            id, deck_id, card_type, term, norm_term, ipa, pos, meaning_vi,
            collocations, synonyms, antonyms,
            tags_json, suspended, state, ease_factor, interval_days, reps,
            lapses, step_index, due_at, last_reviewed_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const card of seed.cards) {
          insertCard.run(
            card.id,
            card.deckId,
            card.cardType,
            card.term,
            normalizeForCompare(card.term),
            card.ipa,
            card.pos,
            card.meaningVi,
            card.collocations,
            card.synonyms,
            card.antonyms,
            JSON.stringify(card.tags),
            card.suspended ? 1 : 0,
            card.srs.state,
            card.srs.easeFactor,
            card.srs.intervalDays,
            card.srs.reps,
            card.srs.lapses,
            card.srs.stepIndex,
            card.srs.dueAt,
            card.srs.lastReviewedAt,
            card.createdAt,
            card.updatedAt,
          );
        }

        db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('seeded', '1')").run();
      });
    }

    return db;
  } catch (err) {
    try {
      db.close();
    } catch {
      // Ignore close error while propagating initialization failure.
    }
    throw err;
  }
}
