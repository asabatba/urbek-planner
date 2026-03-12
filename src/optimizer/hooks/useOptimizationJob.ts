import { useEffect, useRef, useState } from "react";
import {
	createOptimizationJob,
	getOptimizationJob,
	type OptimizeJobState,
} from "../api";
import { serializeDefs } from "../config";
import type { BuildingDefs, OptimizerResult } from "../types";

type ValidationIssue = { message: string };

type UseOptimizationJobParams = {
	width: number;
	height: number;
	enabledDefs: BuildingDefs;
	defsValidation: ValidationIssue[];
};

type UseOptimizationJobResult = {
	running: boolean;
	runState: OptimizeJobState | null;
	runError: string | null;
	elapsed: number | null;
	pendingChanges: boolean;
	displayedResult: OptimizerResult | null;
	displayedDefs: BuildingDefs | null;
	selectedResultAnchor: [number, number] | null;
	setSelectedResultAnchor: React.Dispatch<
		React.SetStateAction<[number, number] | null>
	>;
	handleRun: () => Promise<void>;
	handleClear: () => void;
};

export function useOptimizationJob({
	width,
	height,
	enabledDefs,
	defsValidation,
}: UseOptimizationJobParams): UseOptimizationJobResult {
	const [runState, setRunState] = useState<OptimizeJobState | null>(null);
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

	const running =
		runState?.status === "queued" || runState?.status === "running";
	const pendingChanges =
		lastSuccessfulDefsSig != null &&
		serializeDefs(enabledDefs) !== lastSuccessfulDefsSig;

	async function handleRun() {
		if (defsValidation.length > 0) {
			setRunError(defsValidation[0]?.message ?? "Definitions are invalid.");
			return;
		}
		if (Object.keys(enabledDefs).length === 0) {
			setRunError("Enable at least one building before optimizing.");
			return;
		}

		const token = ++runTokenRef.current;
		const startedAt = performance.now();
		const runDefsSnapshot = structuredClone(enabledDefs) as BuildingDefs;
		setRunError(null);
		setRunStartedAt(startedAt);
		setElapsed(0);

		try {
			const created = await createOptimizationJob({
				width,
				height,
				defs: runDefsSnapshot,
			});
			if (runTokenRef.current !== token) {
				return;
			}
			setRunState({ jobId: created.jobId, status: created.status });

			for (;;) {
				const state = await getOptimizationJob(created.jobId);
				if (runTokenRef.current !== token) {
					return;
				}
				setRunState(state);
				if (state.status === "completed" || state.status === "failed") {
					if (state.status === "completed" && state.result) {
						setDisplayedResult(state.result);
						setDisplayedDefs(runDefsSnapshot);
						setLastSuccessfulDefsSig(serializeDefs(runDefsSnapshot));
						setSelectedResultAnchor(
							state.result.buildingStates[0]?.anchor ?? null,
						);
						setElapsed(performance.now() - startedAt);
						setRunError(null);
					} else {
						setRunError(state.error || "Optimization failed.");
					}
					break;
				}
				await new Promise((resolve) => setTimeout(resolve, 500));
			}
		} catch (error) {
			if (runTokenRef.current !== token) {
				return;
			}
			setRunError(
				error instanceof Error ? error.message : "Unknown optimization error.",
			);
		} finally {
			if (runTokenRef.current === token) {
				setRunStartedAt(null);
			}
		}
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
