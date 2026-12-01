import { parse } from "csv-parse/sync";
import { readFileSync } from "node:fs";
import { osClient } from "./client.ts";
import { searchCandidates } from "./search.ts";

// Retrieval recall@30 over the eval set: is the expected product in the 30-candidate pool? (no LLM, free)
// usage: smoke.ts [queries.csv]   env: TITLE_ONLY=1 (ignore structured fields), SHOW_MISS=1, LIMIT=n
const queries: Record<string, string>[] = parse(readFileSync(process.argv[2] ?? "data/queries_demo.csv"), { columns: true }).slice(0, Number(process.env.LIMIT ?? 1e9));
const client = osClient();
const bySource: Record<string, { hit: number; total: number }> = {};
const ranks: number[] = [];
for (const q of queries) {
	const s = (bySource[q.source || "all"] ??= { hit: 0, total: 0 });
	s.total++;
	const c = await searchCandidates(client, (process.env.TITLE_ONLY ? { title: q.title } : q) as any);
	const idx = c.findIndex((x) => x.id === q.expected_id);
	if (idx >= 0) { s.hit++; ranks.push(idx + 1); }
	else if (process.env.SHOW_MISS) console.log(`MISS [${q.source}]: "${q.title}" -> expected ${q.expected_id.slice(0, 8)}`);
}
const at = (n: number) => ranks.filter((r) => r <= n).length;
const total = queries.length;
for (const [k, s] of Object.entries(bySource)) console.log(`${k}: recall@30 = ${s.hit}/${s.total} (${((s.hit / s.total) * 100).toFixed(1)}%)`);
console.log(`ALL: recall@30 = ${ranks.length}/${total} (${((ranks.length / total) * 100).toFixed(1)}%) | @1=${at(1)} @5=${at(5)} @10=${at(10)} @20=${at(20)}`);
