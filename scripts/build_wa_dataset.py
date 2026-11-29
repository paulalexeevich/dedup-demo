"""Build a catalog + queries dataset from the Walmart-Amazon Magellan/DeepMatcher benchmark
(github.com/anhaidgroup/deepmatcher/blob/master/Datasets.md) -- a well-established, decade-old
entity-matching benchmark where table A (Walmart, 2554 offers) and table B (Amazon, 22074 offers)
come from two genuinely different sites, unlike WDC-Block where A/B turned out to share ~88% of
titles verbatim. Sanity check on this dataset: only 2.1% exact-title overlap between A and B.

Source files (download walmart_amazon_exp_data.zip from the page above):
  data/wa_raw/tableA.csv  -- 2554 offers (id, title, category, brand, modelno, price) -- query pool
  data/wa_raw/tableB.csv  -- 22074 offers, same schema -- catalog / search space
  data/wa_raw/test.csv    -- organic blocking output: 900 distinct queries with 1-10+ candidate
                             pairs each (not a fixed 1:1 or 1:8 design like WDC-Block); 191 queries
                             have >=1 true match (label=1), 709 have none.

Outputs (data/):
  catalog_wa.csv   all 22074 tableB offers
  queries_wa.csv   a sample of N test.csv queries (default 100, split as close to 1:1
                   duplicate/no_match as the available 191/709 pool allows)

usage: build_wa_dataset.py [--seed N] [--n-queries 100] [--suffix _r2] [--exclude-queries data/queries_wa_r1.csv]
  --exclude-queries lets you draw a second, disjoint sample (no shared ltable_id) to validate
  prompt changes without overfitting to examples already inspected.
"""
import argparse, os
import numpy as np
import pandas as pd

ap = argparse.ArgumentParser()
ap.add_argument("--seed", type=int, default=42)
ap.add_argument("--n-queries", type=int, default=100)
ap.add_argument("--suffix", default="")
ap.add_argument("--exclude-queries", nargs="*", default=[])
ap.add_argument("--split", default="test", choices=["test", "train", "valid"], help="which labeled split to sample queries from")
args = ap.parse_args()

SRC = os.path.join(os.path.dirname(__file__), "..", "data", "wa_raw")
OUT = os.path.join(os.path.dirname(__file__), "..", "data")
rng = np.random.default_rng(args.seed)

A = pd.read_csv(f"{SRC}/tableA.csv")
B = pd.read_csv(f"{SRC}/tableB.csv")
test = pd.read_csv(f"{SRC}/{args.split}.csv")
a_idx, b_idx = A.set_index("id"), B.set_index("id")

excluded = set()
for f in args.exclude_queries:
    prior = pd.read_csv(f, dtype=str)
    excluded |= {int(qid[1:]) for qid in prior["query_id"]}


def row(r):
    name = str(r["title"])
    cls = str(r["brand"]) if pd.notna(r["brand"]) else "unknown"
    cat = str(r["category"]) if pd.notna(r["category"]) else cls
    model = f" {r['modelno']}" if pd.notna(r.get("modelno")) else ""
    return {
        "guid": f"w{r.name}", "name": name, "full_name": f"{name}{model}".strip(),
        "pack_type": "", "pack_size": "", "size": "",
        "category": cat, "classification": cls, "image_url": "",
    }


catalog = B.apply(row, axis=1, result_type="expand")
catalog.to_csv(f"{OUT}/catalog_wa.csv", index=False)

per_query = test.groupby("ltable_id")
pos_queries = [q for q, g in per_query if (g["label"] == 1).any() and q not in excluded]
neg_queries = [q for q, g in per_query if not (g["label"] == 1).any() and q not in excluded]
n_half = args.n_queries // 2
sampled = list(rng.choice(pos_queries, size=min(n_half, len(pos_queries)), replace=False)) + \
          list(rng.choice(neg_queries, size=min(args.n_queries - n_half, len(neg_queries)), replace=False))

out = []
for q in sampled:
    g = per_query.get_group(q)
    a = a_idx.loc[q]
    cls = str(a["brand"]) if pd.notna(a["brand"]) else "unknown"
    cat = str(a["category"]) if pd.notna(a["category"]) else cls
    pos = g[g["label"] == 1]
    negs = g[g["label"] == 0]["rtable_id"].tolist()
    out.append({
        "query_id": f"a{q}", "name": str(a["title"]), "pack_type": "", "pack_size": "", "size": "",
        "category": cat, "classification": cls, "image_url": "",
        "label": "duplicate" if len(pos) else "no_match",
        "expected_guid": f"w{pos.iloc[0]['rtable_id']}" if len(pos) else "",
        "expected_guids": f"w{pos.iloc[0]['rtable_id']}" if len(pos) else "",
        "near_miss_guid": f"w{negs[0]}" if negs else "",
        "near_miss_guids": "|".join(f"w{n}" for n in negs),
    })
pd.DataFrame(out).sample(frac=1, random_state=1).to_csv(f"{OUT}/queries_wa{args.suffix}.csv", index=False)

print(f"catalog {len(catalog)} (all of tableB) | queries{args.suffix} {len(out)} "
      f"({sum(1 for o in out if o['label']=='duplicate')} duplicate + {sum(1 for o in out if o['label']=='no_match')} no_match) "
      f"sampled from {len(pos_queries)}+{len(neg_queries)} available test queries")
