# dedup-demo

Open-source demo of a product de-duplication agent: **OpenSearch** (candidate retrieval) + **Pi Durable** (crash-safe LLM agent) + human review UI.

## Modules
1. `src/catalog/` — OpenSearch index, ingest, `searchCandidates()` (hard cap: 30 candidates).
2. `src/agent/` — Pi Durable agent (v2instr instruction), tools `search_catalog` + `record_decision`; decisions, reasoning, searches, tokens and cost saved to `data/demo.sqlite`.
3. `web/` — Next.js (React) human-validation UI: review queue, per-product review screen (candidates, agent reasoning, search attempts; dataset label hidden until revealed) and an Evals page comparing agent runs. Reads packaged runs from `data/review/*.json` (made by `npm run export:run -- <id> <label> <results.db> <catalog.csv>`) and stores human labels in `data/reviews.sqlite`. Runs locally only (labels persist in `data/reviews.sqlite`).

## Run
```bash
npm install
bash scripts/opensearch.sh start      # or: docker compose up -d
python3 scripts/build_demo_dataset.py # TEMPORARY data from existing BrandBank exports (to be replaced by scraped data)
npm run ingest && npm run smoke:search
npm run agent -- --limit 100 --concurrency 8   # uses OPENAI_API_KEY (scripts/with-env.sh loads it)
npm run eval -- --errors
```
Kill the agent mid-run and rerun: finished products are skipped, in-flight ones resume (Pi Durable + idempotent `requestId`).

## Review UI (local)
```bash
npm run web:install   # once
npm run demo          # http://localhost:3100 — no OpenSearch needed, it reads the packaged runs
```
Your clicks are saved to `data/reviews.sqlite`; the Evals page picks them up immediately.
