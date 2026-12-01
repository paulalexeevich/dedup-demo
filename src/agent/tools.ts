import { defineExtension, defineTool, section } from "@earendil-works/pi-durable";
import { arr, obj, opt, str } from "@earendil-works/pi-schema";
import type { DatabaseSync } from "node:sqlite";
import type { Client } from "@opensearch-project/opensearch";
import { searchCandidates, MAX_CANDIDATES, type Candidate } from "../catalog/search.ts";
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
			: c.map((x) => `#${x.rank} id=${x.id} | ${x.title} | package_type=${x.package_type ?? "-"} | package_count=${x.package_count ?? "-"} | volume=${x.volume ?? "-"} | ${x.segment ?? "-"}`).join("\n");

	const searchCatalog = defineTool({
		name: "search_catalog",
		description: `Search the product catalog (OpenSearch). Returns up to ${MAX_CANDIDATES} ranked candidate products.`,
		parameters: obj({
			title: str(),
			package_type: opt(str()),
			package_count: opt(str()),
			volume: opt(str()),
		}),
		replay: "safe", // read-only: safe to rerun after a crash
		execute: async (args, api) => {
			const queryId = queryIdOf(api.conversationId);
			// TEST ONLY: hide the known pair from retrieval (never revealed to the model) to simulate a retrieval miss.
			const prior = (db.prepare("SELECT COUNT(*) c FROM searches WHERE query_id = ?").get(queryId) as { c: number }).c;
			const excludeId = hook && (hook.mode === "always" || prior === 0) ? hook.expected.get(queryId) : undefined;
			const candidates = await searchCandidates(os, args as any, { excludeId });
			db.prepare("INSERT INTO searches (query_id, params, candidates) VALUES (?, ?, ?)").run(queryId, JSON.stringify({ ...args, ...(excludeId ? { _test_excluded: excludeId } : {}) }), JSON.stringify(candidates));
			return { output: [{ type: "text", text: formatCandidates(candidates) }] };
		},
	});

	const recordDecision = defineTool({
		name: "record_decision",
		description: "Record the final dedup decision for the product under review. Call exactly once, at the end.",
		parameters: obj({
			decision: str({ description: '"match" or "no_match"' }),
			matched_ids: arr(str()),
			reasoning: str(),
		}),
		replay: "safe", // idempotent upsert keyed by query id
		execute: async (args, api) => {
			const queryId = queryIdOf(api.conversationId);
			const { decision, matched_ids, reasoning } = args as { decision: string; matched_ids: string[]; reasoning: string };
			if (decision !== "match" && decision !== "no_match") throw new Error('decision must be "match" or "no_match"');
			const seen = new Set<string>();
			for (const r of db.prepare("SELECT candidates FROM searches WHERE query_id = ?").all(queryId) as { candidates: string }[])
				for (const c of JSON.parse(r.candidates) as Candidate[]) seen.add(c.id);
			const bad = matched_ids.filter((g) => !seen.has(g));
			if (bad.length) throw new Error(`these ids never appeared in search results: ${bad.join(", ")}`);
			if (decision === "match" && matched_ids.length === 0) throw new Error('"match" needs at least one matched id');
			if (decision === "no_match" && matched_ids.length > 0) throw new Error('"no_match" must have empty matched_ids');
			db.prepare(
				`INSERT INTO decisions (query_id, run_id, decision, matched_ids, reasoning, model, instruction_version, searches)
				 VALUES (@q, 'pending', @d, @m, @r, 'pending', 'pending', (SELECT COUNT(*) FROM searches WHERE query_id = @q))
				 ON CONFLICT(query_id) DO UPDATE SET decision=@d, matched_ids=@m, reasoning=@r`,
			).run({ q: queryId, d: decision, m: JSON.stringify(matched_ids), r: reasoning });
			return { output: [{ type: "text", text: "Decision recorded." }], control: { terminate: true } };
		},
	});

	return defineExtension({
		name: "dedup",
		sections: [section("dedup-instructions", () => SYSTEM_INSTRUCTIONS, { tag: false })],
		tools: [searchCatalog, recordDecision],
	});
}
