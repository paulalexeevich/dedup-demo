"""Build a catalog + queries dataset from WDC Products (webdatacommons.org/largescaleproductcorpus/wdc-products/),
20%-corner-cases multi-class variant, to test the dedup agent on a public dataset instead of the private BrandBank export.

Source files (download from https://webdatacommons.org/largescaleproductcorpus/wdc-products/ -> 20multi.zip):
  data/wdc_raw/wdcproductsmulti20cc80rnd000un_train_medium.json.gz  -- 1500 offers / 500 clusters (catalog pool)
  data/wdc_raw/wdcproductsmulti20cc80rnd000un_gs.json.gz            -- 1000 offers / same 500 clusters, held-out text (query pool)

Unlike BrandBank, WDC Products has no pack_type/pack_size/size/image; those columns are left empty.
cluster_id plays the role of "same real-world product" (BrandBank's confirmed-duplicate group); a cluster can have
several train offers, so queries carry expected_guids (pipe-separated, ALL true catalog matches), not just one.

Outputs (data/):
  catalog_wdc{suffix}.csv   offers from ~450 clusters (catalog)
  queries_wdc{suffix}.csv   50 "duplicate" queries (gs offer from a catalog cluster) + 50 "no_match" queries
                            (gs offer from a cluster withheld from the catalog -> no true match exists)

usage: build_wdc_dataset.py [--seed N] [--suffix _v2] [--exclude-queries data/queries_wdc.csv ...]
  --exclude-queries lets you build a second, disjoint sample (same source files, no shared query clusters) to
  test prompt changes without overfitting to examples already inspected -- see README "Testing instruction changes".
"""
import argparse, os
import numpy as np
import pandas as pd

ap = argparse.ArgumentParser()
ap.add_argument("--seed", type=int, default=42)
ap.add_argument("--suffix", default="")
ap.add_argument("--exclude-queries", nargs="*", default=[], help="prior queries_wdc*.csv files; their clusters are never reused as queries here")
args = ap.parse_args()

SRC = os.path.join(os.path.dirname(__file__), "..", "data", "wdc_raw")
OUT = os.path.join(os.path.dirname(__file__), "..", "data")
rng = np.random.default_rng(args.seed)

train = pd.read_json(f"{SRC}/wdcproductsmulti20cc80rnd000un_train_medium.json.gz", compression="gzip", lines=True)
gs = pd.read_json(f"{SRC}/wdcproductsmulti20cc80rnd000un_gs.json.gz", compression="gzip", lines=True)
train["id"] = train["id"].astype(str)
gs["id"] = gs["id"].astype(str)
id2cluster = dict(zip(train["id"], train["cluster_id"])) | dict(zip(gs["id"], gs["cluster_id"]))

all_clusters = sorted(train["cluster_id"].unique().tolist())
assert len(all_clusters) == 500

excluded_clusters = set()
for f in args.exclude_queries:
    prior = pd.read_csv(f, dtype=str)
    excluded_clusters |= {id2cluster[qid] for qid in prior["query_id"]}

pool = rng.permutation([c for c in all_clusters if c not in excluded_clusters]).tolist()
assert len(pool) >= 100, f"only {len(pool)} clusters left unused for queries -- exhausted the 500-cluster budget"
heldout_clusters = set(pool[:50])          # withheld from the catalog -> true no_match queries
pos_query_clusters = pool[50:100]          # fresh clusters, WILL be in the catalog -> true duplicate queries
catalog_clusters = set(all_clusters) - heldout_clusters


def row(r):
    name = str(r["title"])
    desc = str(r["description"])[:150] if pd.notna(r["description"]) else ""
    cls = str(r["brand"]) if pd.notna(r["brand"]) else "unknown"
    return {
        "guid": r["id"], "name": name, "full_name": f"{name} {desc}".strip(),
        "pack_type": "", "pack_size": "", "size": "",
        "category": cls, "classification": cls, "image_url": "",
    }


catalog = train[train["cluster_id"].isin(catalog_clusters)].apply(row, axis=1, result_type="expand")
catalog.to_csv(f"{OUT}/catalog_wdc{args.suffix}.csv", index=False)

cluster2catalog_guids: dict[int, list[str]] = {}
for _, r in catalog.iterrows():
    cluster2catalog_guids.setdefault(id2cluster[r["guid"]], []).append(r["guid"])

pos_rows = []
for c in pos_query_clusters:
    q = gs[gs["cluster_id"] == c].sample(1, random_state=rng.integers(1 << 31)).iloc[0]
    pos_rows.append((q, cluster2catalog_guids[c], ""))

neg_rows = []
for c in sorted(heldout_clusters):
    q = gs[gs["cluster_id"] == c].sample(1, random_state=rng.integers(1 << 31)).iloc[0]
    brand = str(q["brand"]) if pd.notna(q["brand"]) else "unknown"
    brand_matches = catalog[catalog["classification"] == brand]
    near_miss = (brand_matches if len(brand_matches) else catalog).sample(1, random_state=rng.integers(1 << 31)).iloc[0]["guid"]
    neg_rows.append((q, [], near_miss))

out = []
for kind, rows in (("duplicate", pos_rows), ("no_match", neg_rows)):
    for q, expected_guids, near_miss_guid in rows:
        cls = str(q["brand"]) if pd.notna(q["brand"]) else "unknown"
        out.append({
            "query_id": q["id"], "name": q["title"], "pack_type": "", "pack_size": "", "size": "",
            "category": cls, "classification": cls, "image_url": "",
            "label": kind, "expected_guid": expected_guids[0] if expected_guids else "",
            "expected_guids": "|".join(expected_guids), "near_miss_guid": near_miss_guid,
        })
pd.DataFrame(out).sample(frac=1, random_state=1).to_csv(f"{OUT}/queries_wdc{args.suffix}.csv", index=False)

print(f"catalog{args.suffix}", len(catalog), "clusters", len(catalog_clusters), "| queries", len(out),
      "(50 duplicate + 50 no_match) | excluded", len(excluded_clusters), "prior query clusters")
