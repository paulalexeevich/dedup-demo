import { defineExtension, defineTool, section } from "@earendil-works/pi-durable";
import { arr, int, obj, opt, str } from "@earendil-works/pi-schema";
import type { DatabaseSync } from "node:sqlite";
import type { Client } from "@opensearch-project/opensearch";
import { searchCandidates, DEFAULT_CANDIDATES, MAX_CANDIDATES, type Candidate } from "../catalog/search.ts";
import { SYSTEM_INSTRUCTIONS } from "./instructions.ts";

/** Resolves the product under review from the durable conversation id (persisted in the results DB). */
export interface TestHook { mode: "first" | "always"; expected: Map<string, string> }

export function makeExtension(db: DatabaseSync, os: Client, hook?: TestHook) {
	const queryIdOf = (conversationId: string): string => {
		const row = db.prepare("SELECT query_id FROM conversations WHERE conversation_id = ?").get(conversationId) as { query_id: string } | undefined;
		if (!row) throw new Error(`no query registered for conversation ${conversationId}`);
		return row.query_id;
	};

	const formatCandidates = (c: Candidate[]) =>
		c.length === 0
			? "No candidates found."
			: c.map((x) => `#${x.rank} guid=${x.guid} | ${x.name} | pack_type=${x.pack_type ?? "-"} | pack_size=${x.pack_size ?? "-"} | size=${x.size ?? "-"} | ${x.classification ?? "-"}`).join("\n");

	const searchCatalog = defineTool({
		name: "search_catalog",
		description:
			`Search the product catalog (OpenSearch). Returns up to ${DEFAULT_CANDIDATES} ranked candidate products by default. ` +
			`topN and fuzziness are optional retrieval controls: widen (topN up to ${MAX_CANDIDATES}, looser fuzziness) when a default-size search found nothing confident and you suspect retrieval missed the match; narrow (fewer candidates, stricter fuzziness) when the name is specific and a wide search returns mostly noise.`,
		parameters: obj({
			name: str(),
			pack_type: opt(str()),
			pack_size: opt(str()),
			size: opt(str()),
			topN: opt(int({ description: `how many ranked candidates to return (1-${MAX_CANDIDATES}, default ${DEFAULT_CANDIDATES} - raise this before giving up on a search that found nothing)`, minimum: 1, maximum: MAX_CANDIDATES })),
			fuzziness: opt(str({ description: '"AUTO" (default, tolerates typos), "1" or "2" (looser, for a name you suspect is garbled), or "0" (exact match only, for a very specific/short name)' })),
		}),
		replay: "safe", // read-only: safe to rerun after a crash
		execute: async (args, api) => {
			const queryId = queryIdOf(api.conversationId);
			const { topN, fuzziness, ...q } = args as { topN?: number; fuzziness?: "AUTO" | "0" | "1" | "2"; [k: string]: unknown };
			// TEST ONLY: hide the known pair from retrieval (never revealed to the model) to simulate a retrieval miss.
			const prior = (db.prepare("SELECT COUNT(*) c FROM searches WHERE query_id = ?").get(queryId) as { c: number }).c;
			const excludeGuid = hook && (hook.mode === "always" || prior === 0) ? hook.expected.get(queryId) : undefined;
			const candidates = await searchCandidates(os, q as any, { topN, fuzziness, excludeGuid });
			db.prepare("INSERT INTO searches (query_id, params, candidates) VALUES (?, ?, ?)").run(queryId, JSON.stringify({ ...args, ...(excludeGuid ? { _test_excluded: excludeGuid } : {}) }), JSON.stringify(candidates));
			return { output: [{ type: "text", text: formatCandidates(candidates) }] };
		},
	});

	const recordDecision = defineTool({
		name: "record_decision",
		description: "Record the final dedup decision for the product under review. Call exactly once, at the end.",
		parameters: obj({
			decision: str({ description: '"match" or "no_match"' }),
			matched_guids: arr(str()),
			reasoning: str(),
		}),
		replay: "safe", // idempotent upsert keyed by query id
		execute: async (args, api) => {
			const queryId = queryIdOf(api.conversationId);
			const { decision, matched_guids, reasoning } = args as { decision: string; matched_guids: string[]; reasoning: string };
			if (decision !== "match" && decision !== "no_match") throw new Error('decision must be "match" or "no_match"');
			const seen = new Set<string>();
			for (const r of db.prepare("SELECT candidates FROM searches WHERE query_id = ?").all(queryId) as { candidates: string }[])
				for (const c of JSON.parse(r.candidates) as Candidate[]) seen.add(c.guid);
			const bad = matched_guids.filter((g) => !seen.has(g));
			if (bad.length) throw new Error(`these guids never appeared in search results: ${bad.join(", ")}`);
			if (decision === "match" && matched_guids.length === 0) throw new Error('"match" needs at least one matched guid');
			if (decision === "no_match" && matched_guids.length > 0) throw new Error('"no_match" must have empty matched_guids');
			db.prepare(
				`INSERT INTO decisions (query_id, run_id, decision, matched_guids, reasoning, model, instruction_version, searches)
				 VALUES (@q, 'pending', @d, @m, @r, 'pending', 'pending', (SELECT COUNT(*) FROM searches WHERE query_id = @q))
				 ON CONFLICT(query_id) DO UPDATE SET decision=@d, matched_guids=@m, reasoning=@r`,
			).run({ q: queryId, d: decision, m: JSON.stringify(matched_guids), r: reasoning });
			return { output: [{ type: "text", text: "Decision recorded." }], control: { terminate: true } };
		},
	});

	return defineExtension({
		name: "dedup",
		sections: [section("dedup-instructions", () => SYSTEM_INSTRUCTIONS, { tag: false })],
		tools: [searchCatalog, recordDecision],
	});
}
