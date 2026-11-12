import { Client } from "@opensearch-project/opensearch";

export const INDEX = process.env.CATALOG_INDEX ?? "demo_products";
export const OS_URL = process.env.OPENSEARCH_URL ?? "http://127.0.0.1:9200";

export function osClient(): Client {
	return new Client({ node: OS_URL });
}

/** Index settings + mapping: a small analogue of BrandBank's products_brandbank_v2 fields. */
export const INDEX_BODY = {
	settings: { number_of_shards: 1, number_of_replicas: 0 },
	mappings: {
		properties: {
			guid: { type: "keyword" },
			name: { type: "text", fields: { keyword: { type: "keyword", ignore_above: 256 } } },
			full_name: { type: "text" },
			pack_type: { type: "keyword" },
			pack_size: { type: "keyword" },
			size: { type: "keyword" },
			category: { type: "keyword" },
			classification: { type: "keyword" },
			image_url: { type: "keyword", index: false },
		},
	},
} as const;
