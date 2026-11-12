import { listRuns, DEFAULT_RUN } from "@/lib/data";
import NavClient from "./NavClient";

export default function Nav() {
	return <NavClient runs={listRuns()} defaultRun={DEFAULT_RUN} />;
}
