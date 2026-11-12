"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export default function NavClient({ runs, defaultRun }: { runs: { run_id: string; label: string }[]; defaultRun: string }) {
	const path = usePathname(); const router = useRouter(); const sp = useSearchParams();
	const run = sp.get("run") ?? defaultRun;
	const q = `?run=${run}`;
	const change = (id: string) => { const n = new URLSearchParams(sp.toString()); n.set("run", id); n.delete("page"); router.push(path.startsWith("/q/") ? `/?run=${id}` : `${path}?${n}`); };
	return (
		<header className="topbar">
			<div className="brand">Dedup Review<small>OpenSearch + Pi Durable</small></div>
			<nav className="nav">
				<Link href={`/${q}`} className={path === "/" || path.startsWith("/q/") ? "active" : ""}>Review queue</Link>
				<Link href={`/evals${q}`} className={path.startsWith("/evals") ? "active" : ""}>Evals</Link>
			</nav>
			<div className="spacer" />
			<label className="small muted">Agent run&nbsp;
				<select value={run} onChange={(e) => change(e.target.value)}>
					{runs.map((r) => <option key={r.run_id} value={r.run_id}>{r.label}</option>)}
				</select>
			</label>
		</header>
	);
}
