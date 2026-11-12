import type { LabelStatus } from "@/lib/metrics";
import type { Review } from "@/lib/types";

export function DecisionBadge({ d }: { d: string | undefined }) {
	if (d === "match") return <span className="badge b-acc">match</span>;
	if (d === "no_match") return <span className="badge b-mute">no match</span>;
	return <span className="badge b-bad">error</span>;
}
export function LabelBadge({ s }: { s: LabelStatus }) {
	if (s === "correct") return <span className="badge b-ok">same as dataset</span>;
	if (s === "different") return <span className="badge b-warn">different product</span>;
	if (s === "no_match") return <span className="badge b-bad">dataset has a pair</span>;
	return <span className="badge b-mute">—</span>;
}
export function ReviewBadge({ r }: { r?: Review }) {
	if (!r) return <span className="badge b-mute">to review</span>;
	if (r.verdict === "match") return <span className="badge b-ok">human: match</span>;
	if (r.verdict === "no_match") return <span className="badge b-warn">human: none</span>;
	return <span className="badge b-mute">unsure</span>;
}
