import { useEffect, useRef, useState } from "react";
import { serializeDefs } from "../config";
import type { BuildingDefs, OptimizerResult } from "../types";
import type { Result } from "../worker/optimizer";

type ValidationIssue = { message: string };
type LocalRunState = {
	jobId: string;
	status: "queued" | "running" | "completed" | "failed";
	startedAt?: string;
	finishedAt?: string;
	error?: string;
	result?: OptimizerResult;
};

type UseOptimizationJobParams = {
	width: number;
	height: number;
	enabledDefs: BuildingDefs;
	defsValidation: ValidationIssue[];
};

type UseOptimizationJobResult = {
	running: boolean;
	runState: LocalRunState | null;
	runError: string | null;
	elapsed: number | null;
	pendingChanges: boolean;
	displayedResult: OptimizerResult | null;
	displayedDefs: BuildingDefs | null;
	selectedResultAnchor: [number, number] | null;
	setSelectedResultAnchor: React.Dispatch<
		React.SetStateAction<[number, number] | null>
	>;
	handleRun: () => void;
	handleClear: () => void;
};

let jobCounter = 0;

export function useOptimizationJob({
	width,
	height,
	enabledDefs,
	defsValidation,
}: UseOptimizationJobParams): UseOptimizationJobResult {
	const [runState, setRunState] = useState<LocalRunState | null>(null);
	const [runError, setRunError] = useState<string | null>(null);
	const [elapsed, setElapsed] = useState<number | null>(null);
	const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
	const [lastSuccessfulDefsSig, setLastSuccessfulDefsSig] = useState<
		string | null
	>(null);
	const [displayedResult, setDisplayedResult] =
		useState<OptimizerResult | null>(null);
	const [displayedDefs, setDisplayedDefs] = useState<BuildingDefs | null>(null);
	const [selectedResultAnchor, setSelectedResultAnchor] = useState<
		[number, number] | null
	>(null);
	const workerRef = useRef<Worker | null>(null);
	const runTokenRef = useRef(0);

	useEffect(() => {
		if (
			(runState?.status !== "queued" && runState?.status !== "running") ||
			runStartedAt == null
		) {
			return;
		}
		const id = window.setInterval(() => {
			setElapsed(performance.now() - runStartedAt);
		}, 100);
		return () => window.clearInterval(id);
	}, [runStartedAt, runState?.status]);

	useEffect(() => {
		if (!displayedResult || displayedResult.buildingStates.length === 0) {
			setSelectedResultAnchor(null);
			return;
		}
		if (
			selectedResultAnchor &&
			displayedResult.buildingStates.some(
				(state) =>
					state.anchor[0] === selectedResultAnchor[0] &&
					state.anchor[1] === selectedResultAnchor[1],
			)
		) {
			return;
		}
		setSelectedResultAnchor(displayedResult.buildingStates[0]?.anchor ?? null);
	}, [displayedResult, selectedResultAnchor]);

	useEffect(() => {
		return () => {
			workerRef.current?.terminate();
		};
	}, []);

	const running =
		runState?.status === "queued" || runState?.status === "running";
	const pendingChanges =
		lastSuccessfulDefsSig != null &&
		serializeDefs(enabledDefs) !== lastSuccessfulDefsSig;

	function handleRun() {
		if (defsValidation.length > 0) {
			setRunError(defsValidation[0]?.message ?? "Definitions are invalid.");
			return;
		}
		if (Object.keys(enabledDefs).length === 0) {
			setRunError("Enable at least one building before optimizing.");
			return;
		}

		workerRef.current?.terminate();
		workerRef.current = null;

		const token = ++runTokenRef.current;
		const jobId = `local-${++jobCounter}`;
		const startedAt = performance.now();
		const startedAtIso = new Date().toISOString();
		const runDefsSnapshot = structuredClone(enabledDefs) as BuildingDefs;

		setRunError(null);
		setRunStartedAt(startedAt);
		setElapsed(0);
		setRunState({ jobId, status: "queued", startedAt: startedAtIso });

		const worker = new Worker(
			new URL("../worker/optimizer.worker.ts", import.meta.url),
			{ type: "module" },
		);
		workerRef.current = worker;

		// Transition to "running" on next tick so the UI can reflect queued first
		setTimeout(() => {
			if (runTokenRef.current === token) {
				setRunState({ jobId, status: "running", startedAt: startedAtIso });
			}
		}, 0);

		worker.onmessage = (
			event: MessageEvent<
				{ type: "result"; result: Result } | { type: "error"; error: string }
			>,
		) => {
			if (runTokenRef.current !== token) return;
			const data = event.data;
			if (data.type === "result") {
				const result = data.result as OptimizerResult;
				setRunState({
					jobId,
					status: "completed",
					startedAt: startedAtIso,
					finishedAt: new Date().toISOString(),
					result,
				});
				setDisplayedResult(result);
				setDisplayedDefs(runDefsSnapshot);
				setLastSuccessfulDefsSig(serializeDefs(runDefsSnapshot));
				setSelectedResultAnchor(result.buildingStates[0]?.anchor ?? null);
				setElapsed(performance.now() - startedAt);
				setRunError(null);
			} else {
				setRunState({
					jobId,
					status: "failed",
					startedAt: startedAtIso,
					finishedAt: new Date().toISOString(),
					error: data.error,
				});
				setRunError(data.error || "Optimization failed.");
			}
			setRunStartedAt(null);
			worker.terminate();
			workerRef.current = null;
		};

		worker.onerror = (event) => {
			if (runTokenRef.current !== token) return;
			const message = event.message || "Worker error";
			setRunState({
				jobId,
				status: "failed",
				startedAt: startedAtIso,
				finishedAt: new Date().toISOString(),
				error: message,
			});
			setRunError(message);
			setRunStartedAt(null);
			worker.terminate();
			workerRef.current = null;
		};

		worker.postMessage({ width, height, defs: runDefsSnapshot });
	}

	function handleClear() {
		setDisplayedResult(null);
		setDisplayedDefs(null);
		setRunState(null);
		setRunError(null);
		setElapsed(null);
		setSelectedResultAnchor(null);
	}

	return {
		running,
		runState,
		runError,
		elapsed,
		pendingChanges,
		displayedResult,
		displayedDefs,
		selectedResultAnchor,
		setSelectedResultAnchor,
		handleRun,
		handleClear,
	};
}
