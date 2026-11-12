"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { Item, Review } from "@/lib/types";
import Thumb from "@/components/Thumb";

type Props = { item: Item; runId: string; filter: string; existing: Review | null; nextId: string | null; datasetStatus: string; datasetBadge: ReactNode };

export default function ReviewPanel({ item, runId, filter, existing, nextId, datasetBadge }: Props) {
	const router = useRouter();
	const [chosen, setChosen] = useState<string[]>(existing?.chosen_guids ?? []);
	const [note, setNote] = useState(existing?.note ?? "");
	const [reviewer, setReviewer] = useState("");
	const [reveal, setReveal] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const agentPicks = item.decision?.matched_guids ?? [];

	useEffect(() => { try { setReviewer(localStorage.getItem("dedup-reviewer") ?? ""); } catch {} }, []);
	useEffect(() => { setChosen(existing?.chosen_guids ?? []); setNote(existing?.note ?? ""); setError(""); }, [item.query_id, existing]);

	const toggle = (g: string) => setChosen((c) => (c.includes(g) ? c.filter((x) => x !== g) : [...c, g]));
	async function save(verdict: "match" | "no_match" | "unsure") {
		setBusy(true); setError("");
		try { localStorage.setItem("dedup-reviewer", reviewer); } catch {}
		const res = await fetch("/api/review", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query_id: item.query_id, verdict, chosen_guids: chosen, note, reviewer }) });
		setBusy(false);
		if (!res.ok) { setError((await res.json().catch(() => ({}))).error ?? "Save failed"); return; }
		router.push(nextId ? `/q/${nextId}?run=${runId}&f=${filter}` : `/?run=${runId}&f=${filter}`);
		router.refresh();
	}
	const expectedInList = item.candidates.some((c) => c.guid === item.expected_guid);

	return (
		<div className="card">
			<div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
				<h2 style={{ margin: 0 }}>Which catalog product is the same? <span className="muted small">({item.candidates.length} unique candidates from {item.searches.length} search{item.searches.length > 1 ? "es" : ""})</span></h2>
				<span className="spacer" />
				<label className="small muted"><input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} /> reveal dataset label</label>
			</div>
			{reveal && (
				<div className="small row-prod" style={{ margin: "10px 0 0" }}>
					<Thumb src={item.expected?.image_url} alt={item.expected?.name ?? "dataset product"} size={64} />
					<div>Dataset says: <b>{item.expected ? `${item.expected.name} · ${[item.expected.pack_type, item.expected.pack_size, item.expected.size].filter(Boolean).join(" · ")}` : item.expected_guid}</b> {datasetBadge}
					{!expectedInList && <span className="badge b-bad" style={{ marginLeft: 6 }}>not among the candidates</span>}</div></div>
			)}
			<div className="actions" style={{ marginTop: 10 }}>
				<button className="btn small" onClick={() => setChosen(agentPicks)}>Use agent’s answer</button>
				<button className="btn small" onClick={() => setChosen([])}>Clear</button>
			</div>
			<div className="tablewrap" style={{ marginTop: 12, maxHeight: 640, overflowY: "auto" }}>
				<table>
					<thead><tr><th style={{ width: 36 }}></th><th>Catalog product</th><th>Pack</th><th>Size</th><th>Rank</th><th></th></tr></thead>
					<tbody>
						{item.candidates.map((c) => {
							const sel = chosen.includes(c.guid), picked = agentPicks.includes(c.guid);
							return (
								<tr key={c.guid} className={`cand ${sel ? "sel" : ""} ${picked ? "agent" : ""}`} onClick={() => toggle(c.guid)} style={{ cursor: "pointer" }}>
									<td><input type="checkbox" checked={sel} onChange={() => toggle(c.guid)} onClick={(e) => e.stopPropagation()} aria-label={`Select ${c.name}`} /></td>
									<td><div className="row-prod"><Thumb src={c.image_url} alt={c.name} /><div>{c.name}<div className="mono muted">{c.guid.slice(0, 8)}</div></div></div></td>
									<td className="small">{[c.pack_type, c.pack_size].filter(Boolean).join(" · ")}</td>
									<td className="small">{c.size}</td>
									<td className="small muted">#{c.best_rank}<span title="search attempts that returned it"> · s{c.found_in.join(",")}</span></td>
									<td>{picked && <span className="badge b-acc">agent pick</span>} {reveal && c.guid === item.expected_guid && <span className="badge b-ok">dataset</span>}</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
			<div style={{ marginTop: 14 }}>
				<textarea placeholder="Note (optional): why, what differs…" value={note} onChange={(e) => setNote(e.target.value)} />
				<div className="actions">
					<input type="text" placeholder="Your name" value={reviewer} onChange={(e) => setReviewer(e.target.value)} style={{ width: 150 }} />
					<span className="spacer" />
					<button className="btn" disabled={busy} onClick={() => save("unsure")}>Unsure</button>
					<button className="btn danger" disabled={busy} onClick={() => { setChosen([]); save("no_match"); }}>None of these match</button>
					<button className="btn ok" disabled={busy || chosen.length === 0} onClick={() => save("match")}>{chosen.length === 0 ? "Select the matching product(s)" : `Save: ${chosen.length} selected ${chosen.length === 1 ? "is" : "are"} the same`}</button>
				</div>
				{existing && <p className="small muted" style={{ margin: "8px 0 0" }}>Previously saved: {existing.verdict}{existing.reviewer ? ` by ${existing.reviewer}` : ""} · {existing.updated_at}</p>}
				{error && <p className="small" style={{ color: "var(--bad)" }}>{error}</p>}
			</div>
		</div>
	);
}
