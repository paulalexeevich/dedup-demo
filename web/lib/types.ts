export type Cand = { guid: string; image_url?: string; name: string; pack_type?: string; pack_size?: string; size?: string; classification?: string; best_rank: number; found_in: number[] };
export type Decision = { decision: "match" | "no_match" | "error"; matched_guids: string[]; reasoning: string; cost_usd: number | null; input_tokens: number | null; output_tokens: number | null };
export type SearchStep = { params: { name: string; pack_type?: string; pack_size?: string; size?: string }; count: number };
export type Item = {
	query_id: string; name: string; pack_type?: string; pack_size?: string; size?: string;
	expected_guid: string; expected: { guid: string; image_url?: string; name: string; pack_type?: string; pack_size?: string; size?: string } | null;
	decision: Decision | null; searches: SearchStep[]; candidates: Cand[];
};
export type Run = { run_id: string; label: string; model: string; instruction_version: string; total_cost_usd: number; catalog: string; items: Item[] };
export type Review = { query_id: string; verdict: "match" | "no_match" | "unsure"; chosen_guids: string[]; note: string; reviewer: string; updated_at: string };
