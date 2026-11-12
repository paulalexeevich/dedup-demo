import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";

/** Results database: agent decisions + reasoning + every search the agent ran + human reviews (for Module 3 / evals). */
export function openResultsDb(path = process.env.RESULTS_DB ?? "data/demo.sqlite"): DatabaseSync {
	mkdirSync("data", { recursive: true });
	const db = new DatabaseSync(path);
	db.exec(`
		PRAGMA journal_mode = WAL;
		CREATE TABLE IF NOT EXISTS conversations (query_id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL);
		CREATE TABLE IF NOT EXISTS searches (
			id INTEGER PRIMARY KEY AUTOINCREMENT, query_id TEXT NOT NULL, params TEXT NOT NULL,
			candidates TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
		);
		CREATE TABLE IF NOT EXISTS decisions (
			query_id TEXT PRIMARY KEY, run_id TEXT NOT NULL, decision TEXT NOT NULL, matched_guids TEXT NOT NULL,
			reasoning TEXT NOT NULL, model TEXT NOT NULL, instruction_version TEXT NOT NULL,
			input_tokens INTEGER, output_tokens INTEGER, cost_usd REAL, searches INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
		);
		CREATE TABLE IF NOT EXISTS reviews (
			query_id TEXT PRIMARY KEY, verdict TEXT NOT NULL, chosen_guids TEXT, note TEXT, reviewer TEXT,
			created_at TEXT NOT NULL DEFAULT (datetime('now'))
		);
	`);
	return db;
}
