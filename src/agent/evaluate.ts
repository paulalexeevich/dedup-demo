import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { openResultsDb } from "../shared/db.ts";

/** Score agent decisions against the 100 golden pairs. */
const db = openResultsDb();
const queries: Record<string, string>[] = parse(readFileSync(process.env.QUERIES_CSV ?? "data/queries_100.csv"), { columns: true });
const dec = new Map((db.prepare("SELECT * FROM decisions").all() as any[]).map((d) => [d.query_id, d]));
let tp = 0, fp = 0, fn = 0, tn = 0, wrongGuid = 0, missing = 0;
const errors: string[] = [];
for (const q of queries) {
	const d = dec.get(q.query_id);
	if (!d || d.decision === "error") { missing++; continue; }
	const matched: string[] = JSON.parse(d.matched_guids);
	// expected_guids (pipe-separated): all catalog entries that are true duplicates of this query (a cluster can
	// have more than one), falling back to the single expected_guid for datasets that only have one.
	const expected = new Set(q.expected_guids ? q.expected_guids.split("|").filter(Boolean) : [q.expected_guid]);
	if (q.label === "duplicate") {
		if (d.decision === "match" && matched.some((g) => expected.has(g))) tp++;
		else if (d.decision === "match") { wrongGuid++; fp++; fn++; errors.push(`WRONG_GUID  ${q.name}`); }
		else { fn++; errors.push(`MISSED      ${q.name}`); }
	} else {
		if (d.decision === "match") { fp++; errors.push(`FALSE_MATCH ${q.name}  (near-miss ${q.near_miss_guid.slice(0, 8)}${matched.includes(q.near_miss_guid) ? " chosen" : ""})`); }
		else tn++;
	}
}
const precision = tp / (tp + fp || 1), recall = tp / (tp + fn || 1);
const cost = (db.prepare("SELECT SUM(cost_usd) s, SUM(input_tokens) i, SUM(output_tokens) o FROM decisions").get() as any);
console.log(`n=${queries.length} missing=${missing} | TP=${tp} FP=${fp} FN=${fn} TN=${tn} (wrong-guid=${wrongGuid})`);
console.log(`precision=${(precision * 100).toFixed(1)}% recall=${(recall * 100).toFixed(1)}% | cost=$${cost.s?.toFixed(2)} tokens in/out=${cost.i}/${cost.o}`);
if (process.argv.includes("--errors")) console.log(errors.join("\n"));
