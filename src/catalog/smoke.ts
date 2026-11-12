import { parse } from "csv-parse/sync";
import { readFileSync } from "node:fs";
import { osClient } from "./client.ts";
import { searchCandidates } from "./search.ts";

// Retrieval recall@30 over the 50 positive golden queries: is the expected guid in the candidate pool?
const queries: Record<string, string>[] = parse(readFileSync(process.argv[2] ?? "data/queries_100.csv"), { columns: true });
const client = osClient();
let hit = 0, total = 0;
const ranks: number[] = [];
for (const q of queries.filter((r) => r.label === "duplicate")) {
	total++;
	const c = await searchCandidates(client, (process.env.NAME_ONLY ? { name: q.name } : q) as any);
	const idx = c.findIndex((x) => x.guid === q.expected_guid);
	if (idx >= 0) { hit++; ranks.push(idx + 1); }
	else if (process.env.SHOW_MISS) console.log(`MISS: "${q.name}" -> expected ${q.expected_guid.slice(0, 8)}`);
}
const at = (n: number) => ranks.filter((r) => r <= n).length;
console.log(`recall@30 = ${hit}/${total} (${((hit / total) * 100).toFixed(0)}%) | @1=${at(1)} @5=${at(5)} @10=${at(10)} @20=${at(20)}`);
