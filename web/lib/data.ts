import "server-only";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Review, Run } from "./types";

// Local data layer: packaged runs (JSON, produced by `npm run export` in the repo root) + a small SQLite file for human labels.
// Local-only by design: labels are saved to data/reviews.sqlite on this machine.
const DATA = process.env.DEMO_DATA_DIR ?? path.resolve(process.cwd(), "../data");
const RUN_DIR = path.join(DATA, "review");
export const DEFAULT_RUN = "100k-size";

const cache = new Map<string, Run>();
export function listRuns(): { run_id: string; label: string }[] {
	const order = ["20k-baseline", "20k-size", "100k-baseline", "100k-size"];
	return fs.readdirSync(RUN_DIR).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""))
		.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
		.map((id) => ({ run_id: id, label: getRun(id).label }));
}
export function getRun(id: string): Run {
	if (!/^[\w.-]+$/.test(id)) throw new Error("bad run id");
	let r = cache.get(id);
	if (!r) { r = JSON.parse(fs.readFileSync(path.join(RUN_DIR, `${id}.json`), "utf8")) as Run; cache.set(id, r); }
	return r;
}

let db: DatabaseSync | undefined;
function reviewsDb() {
	if (!db) {
		db = new DatabaseSync(path.join(DATA, "reviews.sqlite"));
		db.exec(`CREATE TABLE IF NOT EXISTS reviews (query_id TEXT PRIMARY KEY, verdict TEXT NOT NULL, chosen_guids TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', reviewer TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL)`);
	}
	return db;
}
export function getReviews(): Map<string, Review> {
	const rows = reviewsDb().prepare("SELECT * FROM reviews").all() as any[];
	return new Map(rows.map((r) => [r.query_id, { ...r, chosen_guids: JSON.parse(r.chosen_guids) } as Review]));
}
export function saveReview(r: Omit<Review, "updated_at">) {
	reviewsDb().prepare(`INSERT INTO reviews (query_id, verdict, chosen_guids, note, reviewer, updated_at) VALUES (?,?,?,?,?,datetime('now'))
		ON CONFLICT(query_id) DO UPDATE SET verdict=excluded.verdict, chosen_guids=excluded.chosen_guids, note=excluded.note, reviewer=excluded.reviewer, updated_at=excluded.updated_at`)
		.run(r.query_id, r.verdict, JSON.stringify(r.chosen_guids), r.note, r.reviewer);
}
