import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { DatabaseSync } from "node:sqlite";

/**
 * Package one agent run for the review UI: one JSON file with, per query, the product, the agent's decision +
 * reasoning, every search it ran, and the de-duplicated candidate list. The UI never touches OpenSearch/SQLite.
 * usage: export.ts <runId> <label> <results.db> <catalog.csv> [queries.csv]
 */
const [runId, label, dbPath, catalogCsv, queriesCsv = "data/queries_dd.csv"] = process.argv.slice(2);
if (!runId || !label || !dbPath || !catalogCsv) throw new Error("usage: export.ts <runId> <label> <results.db> <catalog.csv> [queries.csv]");

const db = new DatabaseSync(dbPath);
const catalog = new Map<string, any>(parse(readFileSync(catalogCsv), { columns: true }).map((r: any) => [r.guid, r]));
const queries: Record<string, string>[] = parse(readFileSync(queriesCsv), { columns: true });
const images: Record<string, string> = existsSync("data/image_urls.json") ? JSON.parse(readFileSync("data/image_urls.json", "utf8")) : {};
const slim = (r: any) => (r ? { guid: r.guid, image_url: images[r.guid], name: r.name, pack_type: r.pack_type, pack_size: r.pack_size, size: r.size, classification: r.classification } : null);

const items = queries.map((q) => {
	const d = db.prepare("SELECT * FROM decisions WHERE query_id=?").get(q.query_id) as any;
	const searches = (db.prepare("SELECT params, candidates FROM searches WHERE query_id=? ORDER BY id").all(q.query_id) as any[]).map((s) => ({ params: JSON.parse(s.params), candidates: JSON.parse(s.candidates) as any[] }));
	const byGuid = new Map<string, any>();
	searches.forEach((s, i) => s.candidates.forEach((c) => {
		const e = byGuid.get(c.guid) ?? { ...slim(c), best_rank: c.rank, found_in: [] as number[] };
		e.best_rank = Math.min(e.best_rank, c.rank); e.found_in.push(i + 1); byGuid.set(c.guid, e);
	}));
	return {
		query_id: q.query_id, name: q.name, pack_type: q.pack_type, pack_size: q.pack_size, size: q.size,
		expected_guid: q.expected_guid, expected: slim(catalog.get(q.expected_guid)),
		decision: d ? { decision: d.decision, matched_guids: JSON.parse(d.matched_guids), reasoning: d.reasoning, cost_usd: d.cost_usd, input_tokens: d.input_tokens, output_tokens: d.output_tokens } : null,
		searches: searches.map((s) => ({ params: s.params, count: s.candidates.length })),
		candidates: [...byGuid.values()].sort((a, b) => a.best_rank - b.best_rank),
	};
});
const meta = db.prepare("SELECT model, instruction_version, COUNT(*) n, SUM(cost_usd) cost FROM decisions GROUP BY model, instruction_version").get() as any;
mkdirSync("data/review", { recursive: true });
writeFileSync(`data/review/${runId}.json`, JSON.stringify({ run_id: runId, label, model: meta.model, instruction_version: meta.instruction_version, total_cost_usd: meta.cost, catalog: catalogCsv.split("/").pop(), items }));
console.log(`${runId}: ${items.length} items, ${items.reduce((a, i) => a + i.candidates.length, 0)} candidate rows`);
