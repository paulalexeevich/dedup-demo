# dedup-demo

Open-source demo of a product de-duplication agent: **OpenSearch** (candidate retrieval) + **Pi Durable** (crash-safe LLM agent) + human review UI.

## Modules
1. `src/catalog/` — OpenSearch index, ingest, `searchCandidates()` (hard cap: 30 candidates).
2. `src/agent/` — Pi Durable agent (v2instr instruction), tools `search_catalog` + `record_decision`; decisions, reasoning, searches, tokens and cost saved to `data/demo.sqlite`.
3. `web/` — Next.js (React) human-validation UI: review queue, per-product review screen (candidates, agent reasoning, search attempts; dataset label hidden until revealed) and an Evals page comparing agent runs. Reads packaged runs from `data/review/*.json` and stores human labels in `data/reviews.sqlite`. Runs locally only.

## Data schema (one schema for catalog and evals)
`data/catalog_demo.csv` (~100k products, no Wine) and `data/queries_demo.csv` (combined Diageo + Doordash eval set) are built by `scripts/build_demo_catalog.py` from a private product export. IDs are anonymised (salted uuid5) and fields renamed:

| Catalog | Evals |
|---|---|
| `id, title, full_title, package_type, package_count, volume, department, segment, image_url` | `query_id, title, package_type, package_count, volume, segment, source, label, expected_id` |

`source` is `diageo` or `doordash`. Data files are never committed (`data/*` is git-ignored).

## Run (5 steps)
```bash
npm install && npm run web:install
bash scripts/opensearch.sh start              # 1. local OpenSearch (needs vendor/opensearch + vendor/jdk; or: docker compose up -d)
DEDUP_SRC_DATA=<dir> npm run build:data       # 2. build catalog_demo.csv + queries_demo.csv (needs the private source CSVs)
npm run ingest && npm run smoke:search        # 3. index the catalog, check retrieval recall@30 (free, no LLM)
npm run agent -- --limit 100 --concurrency 8  # 4. run the agent (uses OPENAI_API_KEY; scripts/with-env.sh loads it)
npm run eval -- --errors                      # 5. score vs. expected_id, overall and per source
```
Kill the agent mid-run and rerun: finished products are skipped, in-flight ones resume (Pi Durable + idempotent `requestId`). Set `SIZE_INSTR=1` to add the size-tolerance instruction.

## Review UI (local)
```bash
npm run export:run -- demo-size "Demo · size instruction" data/demo.sqlite data/catalog_demo.csv   # package a run for the UI
npm run demo                                  # http://localhost:3100 — no OpenSearch needed, it reads the packaged runs
```
Your clicks are saved to `data/reviews.sqlite`; the Evals page picks them up immediately.
