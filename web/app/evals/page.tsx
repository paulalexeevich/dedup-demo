import { DEFAULT_RUN, getReviews, getRun, listRuns } from "@/lib/data";
import { runMetrics } from "@/lib/metrics";

const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");
const COL = { correct: "var(--ok)", different: "var(--warn)", no_match: "var(--bad)" };

export default async function Evals({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
	const sp = await searchParams; const selected = sp.run ?? DEFAULT_RUN;
	const reviews = getReviews();
	const rows = listRuns().map(({ run_id }) => ({ run: getRun(run_id), m: runMetrics(getRun(run_id), reviews) }));
	const hist = rows.find((r) => r.run.run_id === selected) ?? rows[0]!;

	return (
		<>
			<h1>Evals</h1>
			<p className="sub">All runs use the same {rows[0]!.m.n} submitted Doordash products. “Dataset label” is the BrandBank GUID the dataset expects; human labels (from the review queue) correct it where the dataset is wrong or the agent finds a genuine duplicate.</p>
			<div className="legend"><span><i style={{ background: COL.correct }} />matched the dataset’s product</span><span><i style={{ background: COL.different }} />matched a different product</span><span><i style={{ background: COL.no_match }} />no match</span></div>
			<div className="tablewrap"><table>
				<thead><tr><th>Run</th><th style={{ minWidth: 200 }}>Outcome vs dataset label</th><th>Correct</th><th>Different</th><th>No match</th><th>Searches / product</th><th>Cost</th><th>Human-labeled</th><th>Agent OK vs human</th><th>Dataset label wrong</th></tr></thead>
				<tbody>
					{rows.map(({ run, m }) => (
						<tr key={run.run_id} className="row" style={run.run_id === selected ? { background: "var(--accent-soft)" } : undefined}>
							<td><b>{run.label}</b><div className="small muted">{run.model} · {run.instruction_version}</div></td>
							<td><div className="bar"><i style={{ width: pct(m.correct, m.n), background: COL.correct }} /><i style={{ width: pct(m.different, m.n), background: COL.different }} /><i style={{ width: pct(m.no_match, m.n), background: COL.no_match }} /></div></td>
							<td>{m.correct} <span className="muted small">({pct(m.correct, m.n)})</span></td>
							<td>{m.different}</td><td>{m.no_match}</td>
							<td>{m.avgSearches.toFixed(2)}</td><td>${m.cost.toFixed(2)}</td>
							<td>{m.reviewed}</td>
							<td>{m.reviewed ? `${m.agentOk}/${m.reviewed} (${pct(m.agentOk, m.reviewed)})` : "—"}</td>
							<td>{m.reviewed ? `${m.datasetWrong}/${m.reviewed}` : "—"}</td>
						</tr>
					))}
				</tbody>
			</table></div>
			<div className="card" style={{ marginTop: 20 }}>
				<h2>Search attempts per product — {hist.run.label}</h2>
				<p className="small muted" style={{ marginTop: 0 }}>The agent re-searches (cleaner name, converted units) when none of the top 30 candidates fits.</p>
				{[1, 2, 3, 4].map((k) => (
					<div key={k} style={{ display: "flex", alignItems: "center", gap: 10, margin: "6px 0" }}>
						<span className="small" style={{ width: 70 }}>{k} search{k > 1 ? "es" : ""}</span>
						<div className="bar" style={{ flex: 1 }}><i style={{ width: pct(hist.m.hist[k] ?? 0, hist.m.n), background: "var(--accent)" }} /></div>
						<span className="small muted" style={{ width: 90 }}>{hist.m.hist[k] ?? 0} ({pct(hist.m.hist[k] ?? 0, hist.m.n)})</span>
					</div>
				))}
			</div>
		</>
	);
}
