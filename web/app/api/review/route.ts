import { NextResponse } from "next/server";
import { saveReview } from "@/lib/data";

export async function POST(req: Request) {
	const b = await req.json();
	if (typeof b.query_id !== "string" || !["match", "no_match", "unsure"].includes(b.verdict)) return NextResponse.json({ error: "bad request" }, { status: 400 });
	const chosen: string[] = Array.isArray(b.chosen_guids) ? b.chosen_guids.filter((g: unknown) => typeof g === "string") : [];
	if (b.verdict === "match" && chosen.length === 0) return NextResponse.json({ error: "pick at least one product" }, { status: 400 });
	saveReview({ query_id: b.query_id, verdict: b.verdict, chosen_guids: b.verdict === "match" ? chosen : [], note: String(b.note ?? "").slice(0, 2000), reviewer: String(b.reviewer ?? "").slice(0, 80) });
	return NextResponse.json({ ok: true });
}
