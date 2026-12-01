# dedup-demo

Open-source demo of a product de-duplication agent: **OpenSearch** (candidate retrieval) + **Pi Durable** (crash-safe LLM agent) + human review UI.

A 4-step training session built on top of this repo lives at **[docs/training.html](docs/training.html)** — open it in a browser for the full lesson plan (goals, hands-on exercises, success criteria per step). This README covers the commands that session refers to.

## Modules
1. `src/catalog/` — OpenSearch index, ingest, `searchCandidates()` (hard cap: 30 candidates; agent-controllable via `topN`/`fuzziness`, see Step 4).
2. `src/agent/` — Pi Durable agent, tools `search_catalog` + `record_decision`; decisions, reasoning, searches, tokens and cost saved to a SQLite results DB. Instruction variants in `src/agent/instructions.ts` (`INSTR_SET=brandbank|wdc|retail|category`).
3. `web/` — Next.js (React) human-validation UI: review queue, per-product review screen (candidates, agent reasoning, search attempts; dataset label hidden until revealed) and an Evals page comparing agent runs. Reads packaged runs from `data/review/*.json` (made by `npm run export:run -- <id> <label> <results.db> <catalog.csv>`) and stores human labels in `data/reviews.sqlite`. Runs locally only.

## Setup
```bash
npm install
docker compose up -d            # OpenSearch (or: bash scripts/opensearch.sh start)
bash scripts/fetch_benchmarks.sh # downloads the 3 public benchmarks below into data/*_raw (idempotent)
```
Create a `.env` in the repo root with `OPENAI_API_KEY=sk-...` — it's git-ignored, `scripts/with-env.sh` loads it automatically for every `npm run agent` / `npm run eval` call.

## Datasets
`data/*` is git-ignored by design (third-party benchmark data isn't redistributed here) — `scripts/fetch_benchmarks.sh` downloads it fresh from the original sources, then each `build_*.py` converts it into this repo's `catalog_*.csv` + `queries_*.csv` format.

| Dataset | Source | Build command |
|---|---|---|
| WDC Products (20cc, pairwise) | [webdatacommons.org/.../wdc-products](https://webdatacommons.org/largescaleproductcorpus/wdc-products/) | `python3 scripts/build_wdc_dataset.py` |
| WDC-Block (small, 80cc, end-to-end) | [webdatacommons.org/.../wdc-block](https://webdatacommons.org/largescaleproductcorpus/wdc-block/) | `python3 scripts/build_wdcb_dataset.py` |
| Walmart-Amazon (Magellan/DeepMatcher) | [github.com/anhaidgroup/deepmatcher](https://github.com/anhaidgroup/deepmatcher/blob/master/Datasets.md) | `python3 scripts/build_wa_dataset.py` |

Fourth, private source (BrandBank export + Diageo/Doordash eval sets): `DEDUP_SRC_DATA=<dir> python3 scripts/build_demo_catalog.py` builds `catalog_demo.csv` (~100k products, no Wine, anonymised IDs) and `queries_demo.csv` (combined Diageo + Doordash evals, `source` column). `--rename` writes the same data with renamed fields (`id,title,package_type,package_count,volume,department,segment`, `expected_id`) as `*_renamed.csv`. The source CSVs are not in this repo.

All three take `--seed`, `--n-queries`, `--suffix` and `--exclude-queries <csv...>` (draw a second, disjoint sample to validate a prompt change without overfitting to the sample you tuned on — see Step 2 in the training doc).

## Run the agent
```bash
npm run ingest -- data/catalog_wa.csv        # index a catalog (any of the three above)
npm run smoke:search -- data/queries_wa.csv  # recall@k BEFORE touching the prompt (Step 0)
npm run agent -- --queries data/queries_wa.csv --limit 100 --concurrency 8 \
  --model gpt-5.2            # --model picks any id from the OpenAI provider (Step 3)
npm run eval -- --errors                     # set QUERIES_CSV=... for a non-default queries file
```
`INSTR_SET=wdc|retail|category npm run agent -- ...` switches the system instructions (Step 2). `RESULTS_DB=...sqlite AGENT_DB=...sqlite` before the command keeps separate runs from overwriting each other's results.

Kill the agent mid-run and rerun: finished products are skipped, in-flight ones resume (Pi Durable + idempotent `requestId`).

### Step 1 — auditing results
`scripts/audit_wa_errors.py <results.db> <queries.csv> --adjusted` classifies every false positive/negative by comparing structured `modelno`/`brand` fields (not just raw precision/recall) — see Step 1 in the training doc for the manual-first, Claude-Code-second workflow this is built for.

### Step 4 — retrieval control
`search_catalog`'s `topN` (1-30) and `fuzziness` (`"AUTO"`/`"0"`/`"1"`/`"2"`) are set by the agent itself, not fixed per run — see `src/agent/tools.ts`.

## Review UI (local)
```bash
npm run web:install   # once
npm run demo          # http://localhost:3100 — no OpenSearch needed, it reads the packaged runs
```
Your clicks are saved to `data/reviews.sqlite`; the Evals page picks them up immediately.
