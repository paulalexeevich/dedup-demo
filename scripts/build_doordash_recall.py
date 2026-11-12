"""Doordash P&B-name retrieval-recall set. Queries = raw 'P&B style' names (external, NOT in catalog);
catalog = their expected BB products + US filler from the full BB export. usage: <catalog_size> <suffix>"""
import pandas as pd, os, sys
D = "/Users/pavelp/Desktop/ClaudeVibeCode/Dedup_K/data"; OUT = os.path.join(os.path.dirname(__file__), "..", "data")
size, suf = int(sys.argv[1]), sys.argv[2]
d = pd.read_csv(f"{D}/dataset_diageo_3563_doordash_408_June30.csv"); d = d[d.Dataset == "Doordashus"]
b = pd.read_csv(f"{D}/bb-items-attributes.csv", low_memory=False).drop_duplicates("guid").set_index("guid", drop=False)
d = d[d.expected_guid.isin(b.index)]
exp = b.loc[sorted(set(d.expected_guid))]
filler = b[(b.region == "US") & ~b.index.isin(exp.index) & b.name.notna()].sample(size - len(exp), random_state=3)
cat = pd.concat([exp, filler]); cat["image_url"] = ""
cat[["guid","name","full_name","pack_type","pack_size","size","category","classification","image_url"]].to_csv(f"{OUT}/catalog_dd_{suf}.csv", index=False)
q = d.rename(columns={"P&B style": "name", "source_product_id": "query_id"})
q.assign(label="duplicate")[["query_id","name","pack_type","pack_size","size","label","expected_guid"]].to_csv(f"{OUT}/queries_dd.csv", index=False)
print(suf, "catalog", len(cat), "| unique expected", len(exp), "| queries", len(q))
