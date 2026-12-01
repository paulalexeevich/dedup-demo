import type { Client } from "@opensearch-project/opensearch";
import { INDEX } from "./client.ts";

/** Hard cap on candidates handed to the agent: more choices degrade LLM decisions. */
export const MAX_CANDIDATES = 30;

export interface ProductQuery {
	title: string;
	package_type?: string | null;
	package_count?: string | null;
	volume?: string | null;
}

export interface Candidate {
	rank: number;
	score: number;
	id: string;
	title: string;
	package_type?: string;
	package_count?: string;
	volume?: string;
	department?: string;
	segment?: string;
	image_url?: string;
}

const clean = (v?: string | null) => (v && !["", "nan", "various", "party"].includes(v.trim().toLowerCase()) ? v : undefined);

/**
 * Text relevance on the product title, plus soft boosts (not hard filters) for matching package_type/package_count/volume,
 * so a messy attribute never removes the true match from the pool.
 * `excludeId` is the self-dedup analogue of an exclude-by-id filter.
 */
export async function searchCandidates(
	client: Client,
	q: ProductQuery,
	opts: { topN?: number; excludeId?: string } = {},
): Promise<Candidate[]> {
	const topN = Math.min(opts.topN ?? MAX_CANDIDATES, MAX_CANDIDATES);
	const should: object[] = [];
	for (const [field, value, boost] of [
		["volume", clean(q.volume), 2],
		["package_type", clean(q.package_type), 1],
		["package_count", clean(q.package_count), 1],
	] as const) {
		if (value) should.push({ term: { [field]: { value, boost } } });
	}
	const res = await client.search({
		index: INDEX,
		body: {
			size: topN,
			_source: ["id", "title", "package_type", "package_count", "volume", "department", "segment", "image_url"],
			query: {
				bool: {
					must: [{ multi_match: { query: q.title, fields: ["title^3", "full_title"], type: "best_fields", fuzziness: "AUTO" } }],
					should,
					...(opts.excludeId ? { must_not: [{ term: { id: opts.excludeId } }] } : {}),
				},
			},
		},
	});
	const hits = (res.body as any).hits.hits as Array<{ _score: number; _source: any }>;
	return hits.map((h, i) => ({ rank: i + 1, score: Math.round(h._score * 100) / 100, ...h._source }));
}
