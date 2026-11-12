import type { Item, Review, Run } from "./types";

/** How the agent's decision compares with the dataset's expected GUID (a label, not gospel). */
export type LabelStatus = "correct" | "different" | "no_match" | "none";
export function labelStatus(i: Item): LabelStatus {
	const d = i.decision;
	if (!d || d.decision === "error") return "none";
	if (d.decision === "no_match") return "no_match";
	return d.matched_guids.includes(i.expected_guid) ? "correct" : "different";
}

/** Agent vs a human label: truth = chosen guids (match) or none (no_match). "unsure" reviews are ignored. */
export function agentOkVsHuman(i: Item, r: Review): boolean | null {
	if (r.verdict === "unsure" || !i.decision) return null;
	const d = i.decision;
	if (r.verdict === "no_match") return d.decision === "no_match";
	return d.decision === "match" && d.matched_guids.length > 0 && d.matched_guids.every((g) => r.chosen_guids.includes(g));
}

export function runMetrics(run: Run, reviews: Map<string, Review>) {
	const n = run.items.length;
	const c = { correct: 0, different: 0, no_match: 0, none: 0 };
	const hist: Record<number, number> = {};
	let searches = 0, cost = 0, reviewed = 0, agentOk = 0, datasetWrong = 0;
	for (const i of run.items) {
		c[labelStatus(i)]++;
		hist[i.searches.length] = (hist[i.searches.length] ?? 0) + 1; searches += i.searches.length; cost += i.decision?.cost_usd ?? 0;
		const r = reviews.get(i.query_id); if (!r) continue;
		const ok = agentOkVsHuman(i, r); if (ok === null) continue;
		reviewed++; if (ok) agentOk++;
		const humanSaysExpected = r.verdict === "match" && r.chosen_guids.includes(i.expected_guid);
		if (!humanSaysExpected) datasetWrong++;
	}
	return { n, ...c, hist, avgSearches: searches / n, cost, reviewed, agentOk, datasetWrong };
}
