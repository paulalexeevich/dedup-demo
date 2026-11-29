#!/usr/bin/env bash
# Downloads the public benchmark data the build_*.py scripts need (data/wdc_raw, data/wdcb_raw, data/wa_raw).
# Idempotent: skips a source whose raw files already exist. Run once after `npm install`.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

fetch_zip() { # url, outfile
	echo "Downloading $1"
	curl -fsSL -o "$2" "$1"
}

# --- WDC Products (20cc multi) -> data/wdc_raw/ ---
if [ ! -f "$ROOT/data/wdc_raw/wdcproductsmulti20cc80rnd000un_train_medium.json.gz" ]; then
	mkdir -p "$ROOT/data/wdc_raw"
	fetch_zip "https://data.dws.informatik.uni-mannheim.de/largescaleproductcorpus/data/wdc-products/20multi.zip" "$TMP/20multi.zip"
	unzip -o -j "$TMP/20multi.zip" \
		"wdcproductsmulti20cc80rnd000un_train_medium.json.gz" \
		"wdcproductsmulti20cc80rnd000un_gs.json.gz" \
		-d "$ROOT/data/wdc_raw" >/dev/null
	echo "-> data/wdc_raw ready"
else
	echo "data/wdc_raw already present, skipping"
fi

# --- WDC-Block (small, 80cc) -> data/wdcb_raw/ ---
if [ ! -f "$ROOT/data/wdcb_raw/tableA.csv" ]; then
	mkdir -p "$ROOT/data/wdcb_raw"
	fetch_zip "https://data.dws.informatik.uni-mannheim.de/largescaleproductcorpus/data/wdc-block/wdcproducts80cc20rnd050un_block_s_train_s.zip" "$TMP/block_s.zip"
	unzip -o -j "$TMP/block_s.zip" -d "$ROOT/data/wdcb_raw" >/dev/null
	echo "-> data/wdcb_raw ready"
else
	echo "data/wdcb_raw already present, skipping"
fi

# --- Walmart-Amazon (Magellan/DeepMatcher, Structured) -> data/wa_raw/ ---
if [ ! -f "$ROOT/data/wa_raw/tableA.csv" ]; then
	mkdir -p "$ROOT/data/wa_raw"
	fetch_zip "http://pages.cs.wisc.edu/~anhai/data1/deepmatcher_data/Structured/Walmart-Amazon/walmart_amazon_exp_data.zip" "$TMP/wa.zip"
	unzip -o -j "$TMP/wa.zip" -d "$ROOT/data/wa_raw" >/dev/null
	echo "-> data/wa_raw ready"
else
	echo "data/wa_raw already present, skipping"
fi

echo "All benchmark sources ready. Next: python3 scripts/build_wdc_dataset.py / build_wdcb_dataset.py / build_wa_dataset.py"
