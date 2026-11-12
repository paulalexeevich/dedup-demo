import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { DatabaseSync } from "node:sqlite";

/** Retry-behaviour eval. usage: evaluate_retry.ts <results.db> <first|always> [--verbose] */
const [dbPath, mode] = [process.argv[2]!, process.argv[3]!];
const db = new DatabaseSync(dbPath);
const qs: Record<string, string>[] = parse(readFileSync("data/queries_dd_retry30.csv"), { columns: true });
const agg: Record<string, Record<string, number>> = {};
const bump = (k: string, f: string) => ((agg[k] ??= {})[f] = (agg[k][f] ?? 0) + 1);
for (const q of qs) {
	const d = db.prepare("SELECT * FROM decisions WHERE query_id=?").get(q.query_id) as any;
	const ss = (db.prepare("SELECT params, candidates FROM searches WHERE query_id=? ORDER BY id").all(q.query_id) as any[]).map((s) => ({ p: JSON.parse(s.params), n: JSON.parse(s.candidates).length, hit: JSON.parse(s.candidates).some((c: any) => c.guid === q.expected_guid) }));
	const k = q.kind!;
	bump(k, "n");
	bump(k, ss.length >= 2 ? "re-searched" : "single-search");
	const changedSize = ss.slice(1).some((s) => s.p.size && s.p.size !== ss[0]!.p.size);
	if (changedSize) bump(k, "changed size param");
	const matched: string[] = JSON.parse(d.matched_guids);
	if (mode === "first") bump(k, d.decision === "match" && matched.includes(q.expected_guid!) ? "FOUND pair (correct)" : d.decision === "match" ? "wrong match" : "gave up: no_match");
	else bump(k, d.decision === "no_match" ? "no_match (correct)" : "FALSE match");
	if (process.argv.includes("--verbose")) {
		console.log(`\n[${k}] ${q.name}  (size ${q.size}; catalog ${q.cat_size})\n  decision=${d.decision} searches=${ss.length}`);
		ss.forEach((s, i) => console.log(`   #${i + 1} name="${s.p.name}" size=${s.p.size ?? "-"} pack=${s.p.pack_size ?? "-"} ${s.p._test_excluded ? "[pair hidden]" : ""} -> ${s.n} cands, pair-in-results=${s.hit}`));
	}
}
console.log(`\n== exclude ${mode} ==`); console.log(JSON.stringify(agg, null, 1));
const c = db.prepare("SELECT SUM(cost_usd) s, AVG(searches) a FROM decisions").get() as any;
console.log(`cost $${c.s.toFixed(2)}, avg searches/product ${c.a.toFixed(2)}`);
