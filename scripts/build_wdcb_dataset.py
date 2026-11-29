"""Build a catalog + queries dataset from the official WDC-Block (WDC-B) benchmark
(webdatacommons.org/largescaleproductcorpus/wdc-block/), small variant, 80% corner-cases --
the benchmark's own end-to-end (retrieve-from-full-catalog + match) task, as opposed to the WDC
Products pairwise-classification files used by scripts/build_wdc_dataset.py.

Source files (download wdcproducts80cc20rnd050un_block_s_train_s.zip from the page above):
  data/wdcb_raw/tableA.csv  -- 5000 "new" offers (query pool)
  data/wdcb_raw/tableB.csv  -- 5000 "catalog" offers (search space)
  data/wdcb_raw/test.csv    -- 1000 distinct queries x ~4-5 labeled candidate pairs each:
                               500 queries have exactly one true match (label=1) + 4 hard negatives;
                               500 queries have no true match + 4 hard negatives. 4500 pairs total,
                               but the QUERY-level class balance is 1:1 (500 duplicate / 500 no_match).
  Published end-to-end (blocker+matcher) F1 on this exact variant (SC-Block paper, arxiv 2303.03132,
  k=14): Magellan 59.4%, SupCon 70.5%, Ditto 76.8%, Cross-Encoder 77.1%.

Outputs (data/):
  catalog_wdcb.csv   all 5000 tableB offers (the full search space, matching the benchmark's own scale)
  queries_wdcb.csv   a sample of N test.csv queries (default 100, 1:1 duplicate/no_match), each with
                      expected_guid (the officially labeled true match, if any) and up to 4
                      near_miss_guids (the benchmark's own curated hard-negative candidates for that
                      query -- not a guess, these are what SC-Block et al. are actually scored against)

usage: build_wdcb_dataset.py [--seed N] [--n-queries 100]
"""
import argparse, os
import numpy as np
import pandas as pd

ap = argparse.ArgumentParser()
ap.add_argument("--seed", type=int, default=42)
ap.add_argument("--n-queries", type=int, default=100, help="total queries to sample (split 1:1 duplicate/no_match)")
args = ap.parse_args()

SRC = os.path.join(os.path.dirname(__file__), "..", "data", "wdcb_raw")
OUT = os.path.join(os.path.dirname(__file__), "..", "data")
rng = np.random.default_rng(args.seed)

A = pd.read_csv(f"{SRC}/tableA.csv")
B = pd.read_csv(f"{SRC}/tableB.csv")
test = pd.read_csv(f"{SRC}/test.csv")
a_idx, b_idx = A.set_index("id"), B.set_index("id")


def row(r):
    name = str(r["title"])
    desc = str(r["description"])[:150] if pd.notna(r["description"]) else ""
    cls = str(r["brand"]) if pd.notna(r["brand"]) else "unknown"
    return {
        "guid": f"b{r.name}", "name": name, "full_name": f"{name} {desc}".strip(),
        "pack_type": "", "pack_size": "", "size": "",
        "category": cls, "classification": cls, "image_url": "",
    }


catalog = B.apply(row, axis=1, result_type="expand")
catalog.to_csv(f"{OUT}/catalog_wdcb.csv", index=False)

per_query = test.groupby("ltable_id")
pos_queries = [q for q, g in per_query if (g["label"] == 1).any()]
neg_queries = [q for q, g in per_query if not (g["label"] == 1).any()]
n_half = args.n_queries // 2
sampled = list(rng.choice(pos_queries, size=min(n_half, len(pos_queries)), replace=False)) + \
          list(rng.choice(neg_queries, size=min(args.n_queries - n_half, len(neg_queries)), replace=False))

out = []
for q in sampled:
    g = per_query.get_group(q)
    a = a_idx.loc[q]
    cls = str(a["brand"]) if pd.notna(a["brand"]) else "unknown"
    pos = g[g["label"] == 1]
    negs = g[g["label"] == 0]["rtable_id"].tolist()
    out.append({
        "query_id": f"a{q}", "name": str(a["title"]), "pack_type": "", "pack_size": "", "size": "",
        "category": cls, "classification": cls, "image_url": "",
        "label": "duplicate" if len(pos) else "no_match",
        "expected_guid": f"b{pos.iloc[0]['rtable_id']}" if len(pos) else "",
        "expected_guids": f"b{pos.iloc[0]['rtable_id']}" if len(pos) else "",
        "near_miss_guid": f"b{negs[0]}" if negs else "",
        "near_miss_guids": "|".join(f"b{n}" for n in negs),
    })
pd.DataFrame(out).sample(frac=1, random_state=1).to_csv(f"{OUT}/queries_wdcb.csv", index=False)

print(f"catalog {len(catalog)} (all of tableB) | queries {len(out)} "
      f"({sum(1 for o in out if o['label']=='duplicate')} duplicate + {sum(1 for o in out if o['label']=='no_match')} no_match) "
      f"sampled from {len(pos_queries)}+{len(neg_queries)} official test queries")
