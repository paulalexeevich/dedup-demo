export type Cand = { id: string; image_url?: string; title: string; package_type?: string; package_count?: string; volume?: string; segment?: string; best_rank: number; found_in: number[] };
export type Decision = { decision: "match" | "no_match" | "error"; matched_ids: string[]; reasoning: string; cost_usd: number | null; input_tokens: number | null; output_tokens: number | null };
export type SearchStep = { params: { title: string; package_type?: string; package_count?: string; volume?: string }; count: number };
export type Item = {
	query_id: string; title: string; package_type?: string; package_count?: string; volume?: string; source?: string;
	expected_id: string; expected: { id: string; image_url?: string; title: string; package_type?: string; package_count?: string; volume?: string } | null;
	decision: Decision | null; searches: SearchStep[]; candidates: Cand[];
};
export type Run = { run_id: string; label: string; model: string; instruction_version: string; total_cost_usd: number; catalog: string; items: Item[] };
export type Review = { query_id: string; verdict: "match" | "no_match" | "unsure"; chosen_ids: string[]; note: string; reviewer: string; updated_at: string };
