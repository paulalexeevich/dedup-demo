import { Client } from "@opensearch-project/opensearch";

export const INDEX = process.env.CATALOG_INDEX ?? "demo_products";
export const OS_URL = process.env.OPENSEARCH_URL ?? "http://127.0.0.1:9200";

export function osClient(): Client {
	return new Client({ node: OS_URL });
}

/** Index settings + mapping for the demo catalog (see scripts/build_demo_catalog.py for the schema). */
export const INDEX_BODY = {
	settings: { number_of_shards: 1, number_of_replicas: 0 },
	mappings: {
		properties: {
			id: { type: "keyword" },
			title: { type: "text", fields: { keyword: { type: "keyword", ignore_above: 256 } } },
			full_title: { type: "text" },
			package_type: { type: "keyword" },
			package_count: { type: "keyword" },
			volume: { type: "keyword" },
			department: { type: "keyword" },
			segment: { type: "keyword" },
			image_url: { type: "keyword", index: false },
		},
	},
} as const;
