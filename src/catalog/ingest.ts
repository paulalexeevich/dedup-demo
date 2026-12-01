import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { osClient, INDEX, INDEX_BODY } from "./client.ts";

const file = process.argv[2] ?? "data/catalog_demo.csv";
const rows: Record<string, string>[] = parse(readFileSync(file), { columns: true, skip_empty_lines: true });
const client = osClient();

if ((await client.indices.exists({ index: INDEX })).body) await client.indices.delete({ index: INDEX });
await client.indices.create({ index: INDEX, body: INDEX_BODY as any });

const BATCH = 500;
let errors = 0;
for (let i = 0; i < rows.length; i += BATCH) {
	const body = rows.slice(i, i + BATCH).flatMap((r) => {
		const doc = Object.fromEntries(Object.entries(r).filter(([, v]) => v !== ""));
		return [{ index: { _index: INDEX, _id: r.id } }, doc];
	});
	const res = await client.bulk({ body });
	if ((res.body as any).errors) errors += (res.body as any).items.filter((x: any) => x.index.error).length;
}
await client.indices.refresh({ index: INDEX });
const { body } = await client.count({ index: INDEX });
console.log(`Indexed ${body.count}/${rows.length} docs into "${INDEX}" (${errors} errors) from ${file}`);
