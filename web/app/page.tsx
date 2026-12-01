import Link from "next/link";
import { DEFAULT_RUN, getReviews, getRun } from "@/lib/data";
import { labelStatus } from "@/lib/metrics";
import { DecisionBadge, LabelBadge, ReviewBadge } from "@/components/Badges";

const PAGE = 40;
const FILTERS = [
	["all", "All"], ["todo", "To review"], ["done", "Reviewed"], ["different", "Matched a different product"], ["rejected", "Agent said no match"],
] as const;

export default async function Queue({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
	const sp = await searchParams;
	const runId = sp.run ?? DEFAULT_RUN, f = sp.f ?? "different", q = (sp.q ?? "").toLowerCase(), page = Math.max(1, Number(sp.page ?? 1));
	const run = getRun(runId), reviews = getReviews();
	const pass = (i: (typeof run.items)[number], filter: string) => {
		const s = labelStatus(i);
		return filter === "all" || (filter === "todo" && !reviews.has(i.query_id)) || (filter === "done" && reviews.has(i.query_id)) ||
			(filter === "different" && s === "different") || (filter === "rejected" && s === "no_match");
	};
	const counts = Object.fromEntries(FILTERS.map(([k]) => [k, run.items.filter((i) => pass(i, k)).length]));
	const rows = run.items.filter((i) => pass(i, f) && (!q || i.title.toLowerCase().includes(q)));
	const pages = Math.max(1, Math.ceil(rows.length / PAGE)), cur = Math.min(page, pages);
	const href = (over: Record<string, string>) => `/?${new URLSearchParams({ run: runId, f, ...(q ? { q } : {}), ...over })}`;
	const reviewed = reviews.size;

	return (
		<>
			<h1>Review queue</h1>
			<p className="sub">Submitted products checked against the catalog by the agent ({run.label}, {run.model}). Open a product, look at the candidates and say which catalog product is really the same, if any.</p>
			<div className="stats">
				<div className="card stat"><b>{run.items.length}</b><span>submitted products</span></div>
				<div className="card stat"><b>{reviewed}</b><span>human-reviewed</span></div>
				<div className="card stat"><b>{counts.different}</b><span>agent matched a different product than the dataset</span></div>
				<div className="card stat"><b>{counts.rejected}</b><span>agent said no match, dataset has a pair</span></div>
			</div>
			<div className="tabs">
				{FILTERS.map(([k, label]) => <Link key={k} href={href({ f: k, page: "1" })} className={`tab ${f === k ? "active" : ""}`}>{label} · {counts[k]}</Link>)}
				<form action="/" style={{ marginLeft: "auto" }}>
					<input type="hidden" name="run" value={runId} /><input type="hidden" name="f" value={f} />
					<input type="search" name="q" defaultValue={sp.q ?? ""} placeholder="Search product name…" />
				</form>
			</div>
			<div className="tablewrap"><table>
				<thead><tr><th>Submitted product</th><th>Agent</th><th>vs dataset label</th><th>Searches</th><th>Human</th></tr></thead>
				<tbody>
					{rows.slice((cur - 1) * PAGE, cur * PAGE).map((i) => (
						<tr key={i.query_id} className="row">
							<td><Link href={`/q/${i.query_id}?run=${runId}&f=${f}`}>{i.title}</Link><div className="small muted">{[i.package_type, i.package_count, i.volume].filter(Boolean).join(" · ")}</div></td>
							<td><DecisionBadge d={i.decision?.decision} /></td>
							<td><LabelBadge s={labelStatus(i)} /></td>
							<td className="muted">{i.searches.length}</td>
							<td><ReviewBadge r={reviews.get(i.query_id)} /></td>
						</tr>
					))}
					{rows.length === 0 && <tr><td colSpan={5} className="muted">Nothing here.</td></tr>}
				</tbody>
			</table></div>
			<div className="pager small muted">
				{cur > 1 && <Link href={href({ page: String(cur - 1) })}>← Prev</Link>}
				<span>Page {cur} / {pages} · {rows.length} products</span>
				{cur < pages && <Link href={href({ page: String(cur + 1) })}>Next →</Link>}
			</div>
		</>
	);
}
