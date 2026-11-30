import type { Client } from "@opensearch-project/opensearch";
import { INDEX } from "./client.ts";

/** Default candidates handed to the agent: more choices degrade LLM decisions, so this stays small by default. */
export const DEFAULT_CANDIDATES = 30;
/**
 * Ceiling an agent can explicitly request via topN when it suspects the default-size search missed the match
 * (previously equal to DEFAULT_CANDIDATES, which made "request more" a no-op: default and cap were the same
 * number, so there was never anything to widen into).
 */
export const MAX_CANDIDATES = 100;

export interface ProductQuery {
	name: string;
	pack_type?: string | null;
	pack_size?: string | null;
	size?: string | null;
}

export interface Candidate {
	rank: number;
	score: number;
	guid: string;
	name: string;
	pack_type?: string;
	pack_size?: string;
	size?: string;
	category?: string;
	classification?: string;
	image_url?: string;
}

const clean = (v?: string | null) => (v && !["", "nan", "various", "party"].includes(v.trim().toLowerCase()) ? v : undefined);

/**
 * Text relevance on the product name, plus soft boosts (not hard filters) for matching pack_type/pack_size/size,
 * so a messy attribute never removes the true match from the pool.
 * `excludeGuid` is the self-dedup analogue of BrandBank's GuidExcludeFilter.
 */
export async function searchCandidates(
	client: Client,
	q: ProductQuery,
	opts: { topN?: number; excludeGuid?: string; fuzziness?: "AUTO" | "0" | "1" | "2" } = {},
): Promise<Candidate[]> {
	const topN = Math.min(opts.topN ?? DEFAULT_CANDIDATES, MAX_CANDIDATES);
	const should: object[] = [];
	for (const [field, value, boost] of [
		["size", clean(q.size), 2],
		["pack_type", clean(q.pack_type), 1],
		["pack_size", clean(q.pack_size), 1],
	] as const) {
		if (value) should.push({ term: { [field]: { value, boost } } });
	}
	const res = await client.search({
		index: INDEX,
		body: {
			size: topN,
			_source: ["guid", "name", "pack_type", "pack_size", "size", "category", "classification", "image_url"],
			query: {
				bool: {
					must: [{ multi_match: { query: q.name, fields: ["name^3", "full_name"], type: "best_fields", fuzziness: opts.fuzziness ?? "AUTO" } }],
					should,
					...(opts.excludeGuid ? { must_not: [{ term: { guid: opts.excludeGuid } }] } : {}),
				},
			},
		},
	});
	const hits = (res.body as any).hits.hits as Array<{ _score: number; _source: any }>;
	return hits.map((h, i) => ({ rank: i + 1, score: Math.round(h._score * 100) / 100, ...h._source }));
}
