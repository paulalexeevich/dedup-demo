import Link from "next/link";
import { notFound } from "next/navigation";
import { DEFAULT_RUN, getReviews, getRun } from "@/lib/data";
import { labelStatus } from "@/lib/metrics";
import { DecisionBadge, LabelBadge } from "@/components/Badges";
import ReviewPanel from "./ReviewPanel";
import Thumb from "@/components/Thumb";

export default async function Detail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
	const { id } = await params; const sp = await searchParams;
	const runId = sp.run ?? DEFAULT_RUN, f = sp.f ?? "different";
	const run = getRun(runId), reviews = getReviews();
	const idx = run.items.findIndex((i) => i.query_id === id);
	if (idx < 0) notFound();
	const item = run.items[idx]!;
	const nextTodo = run.items.slice(idx + 1).concat(run.items.slice(0, idx)).find((i) => !reviews.has(i.query_id) && labelStatus(i) !== "correct");
	const d = item.decision;

	return (
		<>
			<p className="small"><Link href={`/?run=${runId}&f=${f}`}>← Review queue</Link> <span className="muted">· {idx + 1} of {run.items.length} · {run.label}</span></p>
			<div className="detail">
				<div className="stack sticky">
					<div className="card">
						<h2 className="muted">Submitted product</h2>
						<div className="pname">{item.name}</div>
						<dl className="kv">
							<dt>pack type</dt><dd>{item.pack_type || "—"}</dd>
							<dt>pack size</dt><dd>{item.pack_size || "—"}</dd>
							<dt>size</dt><dd>{item.size || "—"}</dd>
						</dl>
						<p className="small muted" style={{ margin: "10px 0 0" }}>No image: submitted products come from an external dataset that has none. Compare with the catalog images on the right.</p>
					</div>
					<div className="card">
						<h2 className="muted">Agent decision <DecisionBadge d={d?.decision} /></h2>
						{d?.decision === "match" && (
							<div className="picks">{d.matched_guids.map((g) => { const c = item.candidates.find((x) => x.guid === g); return (
								<div key={g} className="pick"><Thumb src={c?.image_url} alt={c?.name ?? g} size={64} /><div><b>{c?.name ?? g}</b><div className="small muted">{[c?.pack_type, c?.pack_size, c?.size].filter(Boolean).join(" · ")}</div></div></div>); })}</div>
						)}
						<div className="reason">{d?.reasoning ?? "No decision recorded."}</div>
						<h2 className="muted" style={{ marginTop: 14 }}>Search attempts ({item.searches.length})</h2>
						<ol className="steps">
							{item.searches.map((s, i) => (
								<li key={i}><span className="n">{i + 1}</span><span>“{s.params.name}” {s.params.size ? <span className="muted">· {s.params.size}</span> : null} {s.params.pack_size ? <span className="muted">· {s.params.pack_size}</span> : null}<span className="muted"> → {s.count} candidates</span></span></li>
							))}
						</ol>
						<p className="small muted" style={{ marginBottom: 0 }}>{d?.input_tokens ?? "?"} in / {d?.output_tokens ?? "?"} out tokens · ${d?.cost_usd?.toFixed(4) ?? "?"} · {run.model}</p>
					</div>
				</div>
				<ReviewPanel
					item={item} runId={runId} filter={f} existing={reviews.get(item.query_id) ?? null} nextId={nextTodo?.query_id ?? null}
					datasetStatus={labelStatus(item)}
					datasetBadge={<LabelBadge s={labelStatus(item)} />}
				/>
			</div>
		</>
	);
}
