import { type BuildingDefs, type Result, run } from "./optimizer";

type WorkerInput = {
	width: number;
	height: number;
	defs: BuildingDefs;
};

type WorkerOutput =
	| { type: "result"; result: Result }
	| { type: "error"; error: string };

self.onmessage = (event: MessageEvent<WorkerInput>) => {
	const { width, height, defs } = event.data;
	try {
		const result = run(width, height, defs);
		self.postMessage({ type: "result", result } satisfies WorkerOutput);
	} catch (err) {
		self.postMessage({
			type: "error",
			error: err instanceof Error ? err.message : String(err),
		} satisfies WorkerOutput);
	}
};
