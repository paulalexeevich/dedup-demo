import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { openResultsDb } from "../shared/db.ts";

/** Score agent decisions against the combined eval set (data/queries_demo.csv), overall and per source. usage: evaluate.ts [--errors] */
const db = openResultsDb();
const queries: Record<string, string>[] = parse(readFileSync(process.env.QUERIES ?? "data/queries_demo.csv"), { columns: true });
const catalog = new Map<string, Record<string, string>>(
	parse(readFileSync(process.env.CATALOG_CSV ?? "data/catalog_demo.csv"), { columns: true }).map((r: any) => [r.id, r]),
);
const dec = new Map((db.prepare("SELECT * FROM decisions").all() as any[]).map((d) => [d.query_id, d]));
const label = (id?: string) => { const c = catalog.get(id ?? ""); return c ? `${c.title} | ${c.volume}` : id; };

type Stat = { n: number; undecided: number; correct: number; wrong: number; rejected: number; firstHit: number; anyHit: number; retrievedButRejected: number };
const stats: Record<string, Stat> = {};
const wrongRows: string[] = [], rejectRows: string[] = [];
for (const q of queries) {
	const s = (stats[q.source || "all"] ??= { n: 0, undecided: 0, correct: 0, wrong: 0, rejected: 0, firstHit: 0, anyHit: 0, retrievedButRejected: 0 });
	s.n++;
	const d = dec.get(q.query_id);
	if (!d || d.decision === "error") { s.undecided++; continue; }
	const hits = (db.prepare("SELECT candidates FROM searches WHERE query_id=? ORDER BY id").all(q.query_id) as any[])
		.map((r) => (JSON.parse(r.candidates) as any[]).some((c) => c.id === q.expected_id));
	if (hits[0]) s.firstHit++;
	const inAny = hits.some(Boolean); if (inAny) s.anyHit++;
	const matched: string[] = JSON.parse(d.matched_ids);
	if (d.decision === "match" && matched.includes(q.expected_id)) s.correct++;
	else if (d.decision === "match") { s.wrong++; wrongRows.push(`Q: ${q.title}\n   expected: ${label(q.expected_id)}\n   chose:    ${matched.map(label).join(" ; ")}`); }
	else { s.rejected++; if (inAny) { s.retrievedButRejected++; rejectRows.push(`Q: ${q.title}\n   expected: ${label(q.expected_id)}\n   ${String(d.reasoning).slice(0, 220)}`); } }
}
const pc = (x: number, n: number) => `${x}/${n} (${((x / (n || 1)) * 100).toFixed(1)}%)`;
const total = Object.values(stats).reduce((a, s) => { for (const k of Object.keys(s) as (keyof Stat)[]) a[k] += s[k]; return a; }, { n: 0, undecided: 0, correct: 0, wrong: 0, rejected: 0, firstHit: 0, anyHit: 0, retrievedButRejected: 0 } as Stat);
for (const [name, s] of [...Object.entries(stats), ["ALL", total] as [string, Stat]]) {
	const done = s.n - s.undecided;
	console.log(`\n== ${name}: n=${s.n} decided=${done} undecided=${s.undecided}`);
	console.log(`retrieval: expected product in FIRST search top-30: ${pc(s.firstHit, done)} | in ANY search (after agent retries): ${pc(s.anyHit, done)}`);
	console.log(`agent: correct match=${pc(s.correct, done)} | matched a different product=${pc(s.wrong, done)} | no_match=${pc(s.rejected, done)} (retrieved but rejected=${s.retrievedButRejected})`);
}
const c = db.prepare("SELECT SUM(cost_usd) s, AVG(searches) a, SUM(input_tokens) i, SUM(output_tokens) o FROM decisions").get() as any;
console.log(`\ncost $${(c.s ?? 0).toFixed(2)} | avg searches/product ${(c.a ?? 0).toFixed(2)} | tokens in/out=${c.i}/${c.o}`);
if (process.argv.includes("--errors")) console.log(`\n--- matched a different product ---\n${wrongRows.join("\n")}\n\n--- retrieved but rejected ---\n${rejectRows.join("\n")}`);
