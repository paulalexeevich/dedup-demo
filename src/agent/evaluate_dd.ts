import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { DatabaseSync } from "node:sqlite";

/** Full Doordash eval. usage: evaluate_dd.ts <results.db> [--errors] */
const db = new DatabaseSync(process.argv[2]!);
const qs: Record<string, string>[] = parse(readFileSync("data/queries_dd.csv"), { columns: true });
const cat = new Map<string, Record<string, string>>(parse(readFileSync(process.env.CATALOG_CSV ?? "data/catalog_dd_20k.csv"), { columns: true }).map((r: any) => [r.guid, r]));
let n = 0, tp = 0, wrong = 0, miss = 0, noDec = 0, firstHit = 0, anyHit = 0, hitButRejected = 0, noHitMissed = 0;
const searchHist: Record<number, number> = {};
const wrongRows: string[] = [], rejectRows: string[] = [];
for (const q of qs) {
	n++;
	const d = db.prepare("SELECT * FROM decisions WHERE query_id=?").get(q.query_id) as any;
	if (!d || d.decision === "error") { noDec++; continue; }
	const ss = (db.prepare("SELECT candidates FROM searches WHERE query_id=? ORDER BY id").all(q.query_id) as any[]).map((s) => JSON.parse(s.candidates).some((c: any) => c.guid === q.expected_guid));
	searchHist[ss.length] = (searchHist[ss.length] ?? 0) + 1;
	if (ss[0]) firstHit++;
	const inAny = ss.some(Boolean); if (inAny) anyHit++;
	const matched: string[] = JSON.parse(d.matched_guids);
	if (d.decision === "match" && matched.includes(q.expected_guid!)) tp++;
	else if (d.decision === "match") { wrong++; wrongRows.push(`Q: ${q.name}\n   expected: ${cat.get(q.expected_guid!)?.name} | ${cat.get(q.expected_guid!)?.size}\n   chose:    ${matched.map((g) => `${cat.get(g)?.name} | ${cat.get(g)?.size}`).join(" ; ")}`); }
	else { miss++; if (inAny) { hitButRejected++; rejectRows.push(`Q: ${q.name}\n   expected: ${cat.get(q.expected_guid!)?.name} | ${cat.get(q.expected_guid!)?.size}\n   ${d.reasoning.slice(0, 220)}`); } else noHitMissed++; }
}
const pct = (x: number) => `${x}/${n} (${((x / n) * 100).toFixed(1)}%)`;
const sums = db.prepare("SELECT SUM(cost_usd) s, AVG(searches) a FROM decisions").get() as any;
console.log(`n=${n} undecided=${noDec}`);
console.log(`retrieval: pair in FIRST search top-30: ${pct(firstHit)} | in ANY search (after agent retries): ${pct(anyHit)}`);
console.log(`agent: correct match=${pct(tp)} | matched a different product=${pct(wrong)} | no_match=${pct(miss)}`);
console.log(`  no_match split: pair was retrieved but rejected=${hitButRejected} | pair never retrieved=${noHitMissed}`);
console.log(`searches per product: ${JSON.stringify(searchHist)} avg=${sums.a.toFixed(2)} | cost $${sums.s.toFixed(2)}`);
if (process.argv.includes("--errors")) console.log(`\n--- matched a different product ---\n${wrongRows.join("\n")}\n\n--- retrieved but rejected ---\n${rejectRows.join("\n")}`);
