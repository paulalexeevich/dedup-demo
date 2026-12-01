import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { DatabaseSync } from "node:sqlite";

/**
 * Package one agent run for the review UI: one JSON file with, per query, the product, the agent's decision +
 * reasoning, every search it ran, and the de-duplicated candidate list. The UI never touches OpenSearch/SQLite.
 * usage: export.ts <runId> <label> <results.db> <catalog.csv> [queries.csv]
 */
const [runId, label, dbPath, catalogCsv, queriesCsv = "data/queries_demo.csv"] = process.argv.slice(2);
if (!runId || !label || !dbPath || !catalogCsv) throw new Error("usage: export.ts <runId> <label> <results.db> <catalog.csv> [queries.csv]");

const db = new DatabaseSync(dbPath);
const catalog = new Map<string, any>(parse(readFileSync(catalogCsv), { columns: true }).map((r: any) => [r.id, r]));
const queries: Record<string, string>[] = parse(readFileSync(queriesCsv), { columns: true });
const images: Record<string, string> = existsSync("data/image_urls.json") ? JSON.parse(readFileSync("data/image_urls.json", "utf8")) : {};
const slim = (r: any) => (r ? { id: r.id, image_url: images[r.id], title: r.title, package_type: r.package_type, package_count: r.package_count, volume: r.volume, segment: r.segment } : null);

const items = queries.map((q) => {
	const d = db.prepare("SELECT * FROM decisions WHERE query_id=?").get(q.query_id) as any;
	const searches = (db.prepare("SELECT params, candidates FROM searches WHERE query_id=? ORDER BY id").all(q.query_id) as any[]).map((s) => ({ params: JSON.parse(s.params), candidates: JSON.parse(s.candidates) as any[] }));
	const byId = new Map<string, any>();
	searches.forEach((s, i) => s.candidates.forEach((c) => {
		const e = byId.get(c.id) ?? { ...slim(c), best_rank: c.rank, found_in: [] as number[] };
		e.best_rank = Math.min(e.best_rank, c.rank); e.found_in.push(i + 1); byId.set(c.id, e);
	}));
	return {
		query_id: q.query_id, title: q.title, package_type: q.package_type, package_count: q.package_count, volume: q.volume, source: q.source,
		expected_id: q.expected_id, expected: slim(catalog.get(q.expected_id)),
		decision: d ? { decision: d.decision, matched_ids: JSON.parse(d.matched_ids), reasoning: d.reasoning, cost_usd: d.cost_usd, input_tokens: d.input_tokens, output_tokens: d.output_tokens } : null,
		searches: searches.map((s) => ({ params: s.params, count: s.candidates.length })),
		candidates: [...byId.values()].sort((a, b) => a.best_rank - b.best_rank),
	};
});
const meta = db.prepare("SELECT model, instruction_version, COUNT(*) n, SUM(cost_usd) cost FROM decisions GROUP BY model, instruction_version").get() as any;
mkdirSync("data/review", { recursive: true });
writeFileSync(`data/review/${runId}.json`, JSON.stringify({ run_id: runId, label, model: meta.model, instruction_version: meta.instruction_version, total_cost_usd: meta.cost, catalog: catalogCsv.split("/").pop(), items }));
console.log(`${runId}: ${items.length} items, ${items.reduce((a, i) => a + i.candidates.length, 0)} candidate rows`);
