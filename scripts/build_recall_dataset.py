"""Retrieval-recall dataset: N held-out positive queries (confirmed duplicate pairs), partner kept in catalog.
usage: build_recall_dataset.py <catalog_size> <out_suffix>"""
import pandas as pd, numpy as np, os, sys
SRC = os.path.expanduser("~/Documents/dedup_work/data"); OUT = os.path.join(os.path.dirname(__file__), "..", "data")
size, suf = int(sys.argv[1]), sys.argv[2]
pool = pd.concat([pd.read_csv(f"{SRC}/bb_50k_dedup_input.csv"), pd.read_csv(f"{SRC}/bb_10k_dedup_input.csv")]).drop_duplicates("guid")
pool["classification"] = pool["classification"].str.strip(); pool = pool.dropna(subset=["name"]).set_index("guid", drop=False)
conf = pd.read_csv(f"{SRC}/confirmed_duplicates.csv"); conf["dups"] = conf.DUPLICATE_GUID.str.split("|")
members = set(conf.GUID) | {g for d in conf.dups for g in d}
pos = conf[conf.dups.str.len() == 1].assign(A=lambda d: d.GUID, B=lambda d: d.dups.str[0])
pos = pos[pos.A.isin(pool.index) & pos.B.isin(pool.index)].sample(frac=1, random_state=7)
used, rows, cnt = set(), [], {}
for _, r in pos.iterrows():
    c = pool.loc[r.A, "classification"]
    if cnt.get(c, 0) >= 15 or r.A in used or r.B in used: continue
    cnt[c] = cnt.get(c, 0) + 1; used |= {r.A, r.B}; rows.append((r.A, r.B))
    if len(rows) == 100: break
assert len(rows) == 100
qs, bs = {a for a, _ in rows}, {b for _, b in rows}
filler = pool[~pool.index.isin(qs | bs | members)].sample(size - 100, random_state=7)
cat = pd.concat([pool.loc[sorted(bs)], filler]); assert not (set(cat.guid) & qs)
cat["full_name"] = cat.apply(lambda r: " ".join(str(x) for x in [r["name"], r["pack_size"], r["pack_type"], r["size"]] if pd.notna(x)), axis=1)
cat[["guid","name","full_name","pack_type","pack_size","size","category","classification","image_url"]].to_csv(f"{OUT}/catalog_recall_{suf}.csv", index=False)
pd.DataFrame([{"query_id": a, "name": pool.loc[a,"name"], "pack_type": pool.loc[a,"pack_type"], "pack_size": pool.loc[a,"pack_size"], "size": pool.loc[a,"size"], "label": "duplicate", "expected_guid": b} for a, b in rows]).to_csv(f"{OUT}/queries_recall_{suf}.csv", index=False)
print(suf, "catalog", len(cat), "queries", len(rows), dict(pd.Series([pool.loc[a,'classification'] for a,_ in rows]).value_counts().head(5)))
