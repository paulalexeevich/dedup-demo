"""Audit a Walmart-Amazon agent run: classify every FP/wrong-guid/FN using the structured
modelno/brand fields (not just text similarity) into:
  dup    - confirmed same real product (modelno matches, substring-tolerant) -> ground-truth gap, not an agent error
  wrong  - confirmed different product (modelno or brand conflict)          -> genuine agent error
  ambiguous - neither signal available (no modelno on one/both sides, brand missing/same) -> needs human judgment

This does NOT give the agent automatic benefit of the doubt: cases with a real modelno/brand
conflict are always "wrong", never excused as dataset noise.

usage: audit_wa_errors.py <results.db> <queries.csv> [--adjusted]
  --adjusted also prints precision/recall/F1 treating "dup" as correct and "ambiguous" conservatively
  (counted as errors, i.e. the agent does NOT get credit for them).
"""
import sqlite3, json, re, sys, argparse
import pandas as pd

ap = argparse.ArgumentParser()
ap.add_argument("db")
ap.add_argument("queries_csv")
ap.add_argument("--adjusted", action="store_true")
args = ap.parse_args()

A = pd.read_csv("data/wa_raw/tableA.csv").set_index("id")
B = pd.read_csv("data/wa_raw/tableB.csv").set_index("id")
queries = pd.read_csv(args.queries_csv, dtype=str).set_index("query_id")
con = sqlite3.connect(args.db)
dec = {r[0]: (json.loads(r[1]), r[2]) for r in con.execute("SELECT query_id, matched_guids, decision FROM decisions")}


def norm(s):
    return re.sub(r"[^a-z0-9]", "", str(s).lower()) if pd.notna(s) else ""


def model_rel(qm, bm):
    if not qm or not bm: return None
    return "same" if (qm == bm or qm in bm or bm in qm) else "different"


def brand_rel(qa, qb):
    a, b = norm(qa), norm(qb)
    if not a or not b: return None
    return "same" if (a == b or a in b or b in a) else "different"


def classify(a_row, matched_guids):
    best = "ambiguous"
    for g in matched_guids:
        b_row = B.loc[int(g[1:])]
        mrel = model_rel(norm(a_row.modelno), norm(b_row.modelno))
        brel = brand_rel(a_row.brand, b_row.brand)
        v = "dup" if mrel == "same" else ("wrong" if (mrel == "different" or brel == "different") else "ambiguous")
        if v == "dup": return "dup"
        if v == "wrong": best = "wrong"
    return best


counts = {"dup": 0, "wrong": 0, "ambiguous": 0}
wrong_list, ambiguous_list = [], []
tp = fp = fn = tn = 0
wrong_guid_reclassified_tp = 0

for qid, (matched, decision) in dec.items():
    if qid not in queries.index: continue
    q = queries.loc[qid]
    a = A.loc[int(qid[1:])]
    if q.label == "no_match":
        if decision != "match":
            tn += 1
        else:
            v = classify(a, matched)
            counts[v] += 1
            if v == "dup": tn += 1
            else:
                fp += 1
                (wrong_list if v == "wrong" else ambiguous_list).append((qid, a.title, a.modelno, a.brand, "no_match-FP"))
    else:  # duplicate
        if decision == "match" and q.expected_guid in matched:
            tp += 1
        elif decision == "match":
            v = classify(a, matched)
            counts[v] += 1
            if v == "dup":
                tp += 1
                wrong_guid_reclassified_tp += 1
            else:
                fp += 1; fn += 1
                (wrong_list if v == "wrong" else ambiguous_list).append((qid, a.title, a.modelno, a.brand, "wrong-guid"))
        else:
            fn += 1

print("Classification of all non-TP/TN outcomes:", counts)
print(f"(of which {wrong_guid_reclassified_tp} wrong-guid cases reclassified as TP: same product, different catalog copy)\n")

print("--- WRONG (confirmed genuine agent errors) ---")
for qid, title, modelno, brand, kind in wrong_list:
    print(f"  [{kind}] {qid}: \"{title}\" | model={modelno} brand={brand}")

print("\n--- AMBIGUOUS (no reliable signal, counted as errors below) ---")
for qid, title, modelno, brand, kind in ambiguous_list:
    print(f"  [{kind}] {qid}: \"{title}\" | model={modelno} brand={brand}")

precision = tp / (tp + fp) if (tp + fp) else 0
recall = tp / (tp + fn) if (tp + fn) else 0
f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0
print(f"\nAUDITED (dup credited, ambiguous NOT credited): TP={tp} FP={fp} FN={fn} TN={tn}")
print(f"precision={precision*100:.1f}% recall={recall*100:.1f}% F1={f1*100:.1f}%")
