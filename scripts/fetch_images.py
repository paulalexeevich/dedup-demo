"""Fetch image URLs for every catalog product shown in the review UI (candidates + dataset-expected) from the BB OpenSearch index.
Read-only. Uses GSC_PRODUCTS_API_ES from the environment (never printed). Output: data/image_urls.json {guid: url}"""
import json, glob, os, sys
from concurrent.futures import ThreadPoolExecutor
from elasticsearch import Elasticsearch

guids = set()
for f in glob.glob("data/review/*.json"):
    for it in json.load(open(f))["items"]:
        guids.add(it["expected_guid"]); guids.update(c["guid"] for c in it["candidates"])
guids = sorted(guids); print("unique products:", len(guids), flush=True)

es = Elasticsearch(os.environ["GSC_PRODUCTS_API_ES"], verify_certs=False, request_timeout=60)
def fetch(batch):
    r = es.search(index="products_brandbank_v2", body={"query": {"terms": {"guid": batch}}, "size": 100, "_source": ["guid", "image_url", "photos"]})
    out = {}
    for h in r["hits"]["hits"]:
        s = h["_source"]; url = s.get("image_url")
        if not url:
            for p in s.get("photos") or []:
                if p.get("proxy_base_url"): url = p["proxy_base_url"] + "/small"; break
        if url: out[s["guid"]] = url
    return out
batches = [guids[i:i + 100] for i in range(0, len(guids), 100)]
urls = {}
with ThreadPoolExecutor(6) as ex:
    for i, o in enumerate(ex.map(fetch, batches)):
        urls.update(o)
        if i % 40 == 0: print(f"  {i}/{len(batches)} batches, {len(urls)} with image", flush=True)
json.dump(urls, open("data/image_urls.json", "w"))
print(f"images for {len(urls)}/{len(guids)} products ({len(urls)/len(guids):.0%})")
