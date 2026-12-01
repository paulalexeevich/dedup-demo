"""Build the anonymised demo catalog (~100k) + combined Diageo/Doordash eval set with ONE shared field schema.

- Catalog: every eval expected product + random US filler, no Wine, up to TARGET rows.
- Evals:   Diageo (3,563) + Doordashus (408) rows whose expected product is in the catalog.
- IDs are remapped with a salted uuid5 (same mapping for catalog.id, queries.expected_id, queries.query_id).
  Salt + id_map.csv live in data/private/ (git-ignored) - never publish them.
- Fields are renamed per SCHEMA below; build once, used by both files.

usage: DEDUP_SRC_DATA=<dir with bb-items-attributes.csv + dataset_diageo_3563_doordash_408_June30.csv> build_demo_catalog.py [target]
"""
import os, sys, uuid
import pandas as pd

SRC = os.environ.get("DEDUP_SRC_DATA", "./source_data")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
PRIV = os.path.join(OUT, "private"); os.makedirs(PRIV, exist_ok=True)
TARGET = int(sys.argv[1]) if len(sys.argv) > 1 else 100_000
EXCLUDE = {"wine"}  # lower-case classification values left out (Spirits is kept)

# one schema for catalog AND evals: BB/source name -> demo name
SCHEMA = {"guid": "id", "name": "title", "full_name": "full_title", "pack_type": "package_type",
          "pack_size": "package_count", "size": "volume", "category": "department", "classification": "segment"}

salt_file = os.path.join(PRIV, "id_salt.txt")
if not os.path.exists(salt_file): open(salt_file, "w").write(uuid.uuid4().hex)
NS = uuid.UUID(int=uuid.uuid5(uuid.NAMESPACE_URL, open(salt_file).read().strip()).int)
new_id = lambda x: str(uuid.uuid5(NS, str(x)))

bb = pd.read_csv(f"{SRC}/bb-items-attributes.csv", low_memory=False).drop_duplicates("guid")
bb["classification"] = bb["classification"].str.strip(); bb["category"] = bb["category"].str.strip()
bb = bb[bb.name.notna()].set_index("guid", drop=False)
bb["excluded"] = bb.classification.str.lower().isin(EXCLUDE)
print("excluded classifications present:", sorted(bb[bb.excluded].classification.unique()))

# ---- evals ---------------------------------------------------------------
ev = pd.read_csv(f"{SRC}/dataset_diageo_3563_doordash_408_June30.csv")
n0 = len(ev)
ev = ev[ev.expected_guid.isin(bb.index)]; n1 = len(ev)
ev = ev[~bb.loc[ev.expected_guid, "classification"].str.lower().isin(EXCLUDE).values]
print(f"eval rows: {n0} -> in BB {n1} -> after exclusions {len(ev)}\n", ev.Dataset.value_counts().to_dict())

# ---- catalog -------------------------------------------------------------
exp_ids = sorted(set(ev.expected_guid))
pool = bb[(bb.region == "US") & ~bb.excluded & ~bb.index.isin(exp_ids)]
filler = pool.sample(min(len(pool), TARGET - len(exp_ids)), random_state=11)
cat = pd.concat([bb.loc[exp_ids], filler])
cat["full_name"] = cat.apply(lambda r: " ".join(str(x) for x in [r["name"], r["pack_size"], r["pack_type"], r["size"]] if pd.notna(x)), axis=1)
cat["image_url"] = ""
id_map = {g: new_id(g) for g in cat.guid}
cat = cat[list(SCHEMA) + ["image_url"]].rename(columns=SCHEMA)
cat["id"] = cat["id"].map(id_map)
cat.to_csv(f"{OUT}/catalog_demo.csv", index=False)

# ---- queries -------------------------------------------------------------
q = pd.DataFrame({
    "query_id": ev.source_product_id.map(new_id),
    "title": ev["P&B style"],
    "package_type": ev.pack_type, "package_count": ev.pack_size, "volume": ev["size"],
    "segment": bb.loc[ev.expected_guid, "classification"].values,
    "source": ev.Dataset.str.lower().str.replace("doordashus", "doordash"),
    "label": "duplicate",
    "expected_id": ev.expected_guid.map(id_map),
})
assert q.expected_id.notna().all() and set(q.expected_id) <= set(cat.id) and q.query_id.is_unique
q.to_csv(f"{OUT}/queries_demo.csv", index=False)

pd.DataFrame({"orig_guid": list(id_map), "id": list(id_map.values())}).to_csv(f"{PRIV}/id_map.csv", index=False)
pd.DataFrame({"orig_source_product_id": ev.source_product_id.values, "query_id": q.query_id.values}).to_csv(f"{PRIV}/query_id_map.csv", index=False)
print(f"catalog_demo.csv: {len(cat)} rows ({len(exp_ids)} eval-expected + {len(filler)} filler)")
print(cat.segment.value_counts().head(8).to_string())
print(f"queries_demo.csv: {len(q)} rows")
