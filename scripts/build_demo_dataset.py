"""Build the TEMPORARY demo dataset from existing BrandBank exports (to be replaced by scraped data).

Outputs (data/):
  catalog_5k.csv       5,000 products to index (the "BrandBank analogue")
  queries_100.csv      100 held-out query products, each with expected_guid / label
Golden pairs: 50 positives (query A is a confirmed duplicate of catalog product B)
              50 negatives (query A was visually DISPROVED against catalog product B -> expected no_match)
"""
import pandas as pd, numpy as np, os
SRC = os.path.expanduser("~/Documents/dedup_work/data")
OUT = os.path.join(os.path.dirname(__file__), "..", "data")
rng = np.random.default_rng(42)

pool = pd.concat([pd.read_csv(f"{SRC}/bb_50k_dedup_input.csv"), pd.read_csv(f"{SRC}/bb_10k_dedup_input.csv")]).drop_duplicates("guid")
pool["classification"] = pool["classification"].str.strip()
pool = pool.dropna(subset=["name"]).set_index("guid", drop=False)

conf = pd.read_csv(f"{SRC}/confirmed_duplicates.csv")
dis = pd.read_csv(f"{SRC}/disproved_pairs.csv")
conf["dups"] = conf.DUPLICATE_GUID.str.split("|")
# every guid that is part of ANY confirmed duplicate relation (so negatives/filler stay clean)
dup_members = set(conf.GUID) | {g for d in conf.dups for g in d}

used = set()  # each guid appears in at most one selected pair

def pick(df, n, cap_per_class=12):
    df = df.sample(frac=1, random_state=42)
    out, counts = [], {}
    for _, r in df.iterrows():
        c = pool.loc[r["A"], "classification"]
        if counts.get(c, 0) >= cap_per_class or r["A"] in used or r["B"] in used: continue
        counts[c] = counts.get(c, 0) + 1; used.update([r["A"], r["B"]]); out.append(r)
        if len(out) == n: break
    return pd.DataFrame(out)

# positives: exactly one confirmed duplicate, both present in pool
pos = conf[conf.dups.str.len() == 1].assign(A=lambda d: d.GUID, B=lambda d: d.dups.str[0])
pos = pos[pos.A.isin(pool.index) & pos.B.isin(pool.index)]
pos = pick(pos[["A", "B"]], 50)

# negatives: disproved pair where neither side belongs to any confirmed duplicate relation
neg = dis.rename(columns={"GUID_A": "A", "GUID_B": "B"})[["A", "B"]]
neg = neg[neg.A.isin(pool.index) & neg.B.isin(pool.index) & ~neg.A.isin(dup_members) & ~neg.B.isin(dup_members)]
neg = neg[~neg.A.isin(pos.A) & ~neg.A.isin(pos.B) & ~neg.B.isin(pos.A) & ~neg.B.isin(pos.B)].drop_duplicates("A")
neg = pick(neg, 50)

assert len(pos) == 50 and len(neg) == 50, (len(pos), len(neg))
query_guids = set(pos.A) | set(neg.A)
catalog_must = set(pos.B) | set(neg.B)
assert not (query_guids & catalog_must)

filler_pool = pool[~pool.index.isin(query_guids | catalog_must | dup_members)]
filler = filler_pool.sample(5000 - len(catalog_must), random_state=42)
catalog = pd.concat([pool.loc[sorted(catalog_must)], filler])
assert len(catalog) == 5000 and not (set(catalog.guid) & query_guids)

def full_name(r):
    return " ".join(str(x) for x in [r["name"], r.get("pack_size"), r.get("pack_type"), r.get("size")] if pd.notna(x))
catalog = catalog.assign(full_name=catalog.apply(full_name, axis=1))
cols = ["guid", "name", "full_name", "pack_type", "pack_size", "size", "category", "classification", "image_url"]
catalog[cols].to_csv(f"{OUT}/catalog_5k.csv", index=False)

rows = []
for kind, df in (("duplicate", pos), ("no_match", neg)):
    for _, r in df.iterrows():
        q = pool.loc[r["A"]]
        rows.append({"query_id": q.guid, "name": q["name"], "pack_type": q.pack_type, "pack_size": q.pack_size, "size": q["size"],
                     "category": q.category, "classification": q.classification, "image_url": q.image_url,
                     "label": kind, "expected_guid": r["B"] if kind == "duplicate" else "",
                     "near_miss_guid": r["B"] if kind == "no_match" else ""})
pd.DataFrame(rows).sample(frac=1, random_state=1).to_csv(f"{OUT}/queries_100.csv", index=False)
print("catalog", len(catalog), "| queries", len(rows)); print(catalog.classification.value_counts().head(6))
