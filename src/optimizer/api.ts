import type { BuildingDefs, OptimizerResult } from "./types";

export type OptimizeJobStatus = "queued" | "running" | "completed" | "failed";

export type OptimizeJobResponse = {
	jobId: string;
	status: OptimizeJobStatus;
};

export type OptimizeJobState = {
	jobId: string;
	status: OptimizeJobStatus;
	startedAt?: string;
	finishedAt?: string;
	error?: string;
	result?: OptimizerResult;
};

type CreateJobInput = {
	width: number;
	height: number;
	defs: BuildingDefs;
};

async function parseJSON<T>(response: Response): Promise<T> {
	const payload = (await response.json()) as T | { error?: string };
	if (!response.ok) {
		const message =
			typeof payload === "object" &&
			payload !== null &&
			"error" in payload &&
			typeof payload.error === "string"
				? payload.error
				: `Request failed with status ${response.status}`;
		throw new Error(message);
	}
	return payload as T;
}

export async function createOptimizationJob(
	input: CreateJobInput,
): Promise<OptimizeJobResponse> {
	const response = await fetch("/api/optimize/jobs", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return parseJSON<OptimizeJobResponse>(response);
}

export async function getOptimizationJob(
	jobId: string,
): Promise<OptimizeJobState> {
	const response = await fetch(`/api/optimize/jobs/${jobId}`);
	return parseJSON<OptimizeJobState>(response);
}

export async function waitForOptimizationResult(
	jobId: string,
	options?: { intervalMs?: number },
): Promise<OptimizeJobState> {
	const intervalMs = options?.intervalMs ?? 500;
	for (;;) {
		const state = await getOptimizationJob(jobId);
		if (state.status === "completed" || state.status === "failed") {
			return state;
		}
		await new Promise((resolve) => setTimeout(resolve, intervalMs));
	}
}
