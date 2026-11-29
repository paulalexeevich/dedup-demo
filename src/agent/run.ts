import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai/models";
import { openaiProvider } from "@earendil-works/pi-ai/providers/openai";
import { createRegistry, Harness, UsageDoc } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { osClient } from "../catalog/client.ts";
import { openResultsDb } from "../shared/db.ts";
import { makeExtension } from "./tools.ts";
import { INSTRUCTION_VERSION } from "./instructions.ts";

const ctx = BACKGROUND_CONTEXT;
const arg = (name: string, d: string) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1]! : d; };
const LIMIT = Number(arg("limit", "100"));
const CONCURRENCY = Number(arg("concurrency", "8"));
const MODEL_ID = arg("model", process.env.DEMO_MODEL ?? "gpt-5.2");
const QUERIES = arg("queries", "data/queries_100.csv");

const db = openResultsDb();
const queries: Record<string, string>[] = parse(readFileSync(QUERIES), { columns: true }).slice(0, LIMIT);

const models = createModels();
models.setProvider(openaiProvider()); // reads OPENAI_API_KEY
const registry = createRegistry();
const testMode = process.env.TEST_EXCLUDE as "first" | "always" | undefined;
const hook = testMode ? { mode: testMode, expected: new Map(queries.map((q) => [q.query_id, q.expected_guid!] as [string, string])) } : undefined;
registry.install(makeExtension(db, osClient(), hook));
const harness = await Harness.open(await openNodeSqliteStorage(process.env.AGENT_DB ?? "data/agent.sqlite"), { models, registry }, ctx);
harness.resume(); // continue anything a previous (crashed) process left unfinished

const promptFor = (q: Record<string, string>) =>
	`Query product (query_id ${q.query_id}):\n- name: ${q.name}\n- pack_type: ${q.pack_type || "unknown"}\n- pack_size: ${q.pack_size || "unknown"}\n- size: ${q.size || "unknown"}\n- category: ${q.category || q.classification || "unknown"}\n\nDoes this product already exist in the catalog?`;

async function processOne(q: Record<string, string>) {
	const done = db.prepare("SELECT decision, run_id FROM decisions WHERE query_id = ?").get(q.query_id) as { decision: string; run_id: string } | undefined;
	if (done && done.run_id !== "pending" && done.decision !== "error") return "cached";

	const row = db.prepare("SELECT conversation_id FROM conversations WHERE query_id = ?").get(q.query_id) as { conversation_id: string } | undefined;
	let conversation;
	// one conversation per product (independent context); id persisted so a restart reattaches to the same one
	if (!row) {
		conversation = await harness.createConversation(
			{ ownership: { kind: "ownerless" }, agent: { model: { provider: "openai", modelId: MODEL_ID }, maxTurns: 8 } },
			ctx,
		);
		db.prepare("INSERT INTO conversations (query_id, conversation_id) VALUES (?, ?)").run(q.query_id, conversation.id);
	} else {
		conversation = await harness.conversation(row.conversation_id as any, ctx);
	}
	const submission = await conversation!.submit({ type: "input", content: promptFor(q), requestId: `dedup:${q.query_id}` }, ctx);
	const settled = await submission.wait(ctx);

	const usage = (await harness.snapshot(UsageDoc, conversation!.id, ctx)) as any;
	const u = usage?.models?.[`openai/${MODEL_ID}`] ?? {};
	const decided = db.prepare("SELECT decision FROM decisions WHERE query_id = ?").get(q.query_id);
	if (!decided) {
		db.prepare("INSERT OR REPLACE INTO decisions (query_id, run_id, decision, matched_guids, reasoning, model, instruction_version, searches) VALUES (?,?,?,?,?,?,?,0)")
			.run(q.query_id, submission.id, "error", "[]", `run ended without a decision: ${JSON.stringify(settled).slice(0, 300)}`, MODEL_ID, INSTRUCTION_VERSION);
		return "error";
	}
	db.prepare("UPDATE decisions SET run_id=?, model=?, instruction_version=?, input_tokens=?, output_tokens=?, cost_usd=? WHERE query_id=?")
		.run(submission.id, MODEL_ID, INSTRUCTION_VERSION, u.input ?? null, u.output ?? null, u.cost?.total ?? null, q.query_id);
	return "done";
}

const t0 = Date.now();
const counts: Record<string, number> = {};
let next = 0;
async function worker() {
	while (next < queries.length) {
		const q = queries[next++]!;
		try {
			const r = await processOne(q);
			counts[r] = (counts[r] ?? 0) + 1;
		} catch (e) {
			counts.exception = (counts.exception ?? 0) + 1;
			console.error(`ERR ${q.query_id} (${q.name}):`, (e as Error).message);
		}
		const n = Object.values(counts).reduce((a, b) => a + b, 0);
		if (n % 10 === 0 || n === queries.length) console.log(`[${n}/${queries.length}] ${JSON.stringify(counts)} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
	}
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
await harness.close(ctx);
console.log("finished", JSON.stringify(counts), `${((Date.now() - t0) / 1000).toFixed(0)}s`);
