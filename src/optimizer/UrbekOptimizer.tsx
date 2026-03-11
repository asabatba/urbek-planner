import { useEffect, useMemo, useRef, useState } from "react";
import {
	createOptimizationJob,
	getOptimizationJob,
	type OptimizeJobState,
} from "./api";
import { Btn, Lab, NI, Panel, Row } from "./components";
import {
	cloneBuildingDef,
	createEmptyBuildingDef,
	createUniqueBuildingKey,
	formatDefsExport,
	normalizeDefsInput,
	resolveBuildingAppearance,
	serializeDefs,
	validateBuildingDef,
	validateDefs,
} from "./config";
import DEFAULT_DEFS from "./defs";
import { assignInlineVars } from "./inline-vars";
import { themeClass, vars } from "./theme.css";
import type {
	BuildingCount,
	BuildingDef,
	BuildingDefs,
	BuildingRequirement,
	OptimizerResult,
	ResourceMap,
} from "./types";
import * as styles from "./UrbekOptimizer.css";
import {
	getAllRes,
	getFootprint,
	makeColorMap,
	makeMarkMap,
} from "./view-model";

type RequirementDraft = {
	type: "count" | "environment";
	target: string;
	radius: string;
	operator: "=" | "==" | ">=" | "<=" | ">" | "<";
	value: string;
};

type EditorDraft = {
	key: string;
	footprintW: string;
	footprintH: string;
	productionText: string;
	consumptionText: string;
	storageText: string;
	roadDistanceMax: string;
	residents: string;
	happiness: string;
	color: string;
	mark: string;
	requirements: RequirementDraft[];
};

type DraftEvaluation = {
	normalizedKey: string;
	def: BuildingDef;
	issues: string[];
};

const initialDefs = normalizeDefsInput(DEFAULT_DEFS) ?? {};
const requirementOperators: RequirementDraft["operator"][] = [
	"=",
	"==",
	">=",
	"<=",
	">",
	"<",
];

function formatBuildingDraft(def: BuildingDef) {
	return JSON.stringify(def, null, 2);
}

function formatMapText(map?: ResourceMap) {
	if (!map || Object.keys(map).length === 0) {
		return "";
	}
	return Object.entries(map)
		.sort(([left], [right]) => left.localeCompare(right))
		.map(([key, value]) => `${key}: ${value}`)
		.join("\n");
}

function createRequirementDraft(req: BuildingRequirement): RequirementDraft {
	return {
		type: req.type,
		target: req.target,
		radius: String(req.radius),
		operator: req.operator,
		value: String(req.value),
	};
}

function createEditorDraft(key: string, def: BuildingDef): EditorDraft {
	return {
		key,
		footprintW: def.footprint?.w != null ? String(def.footprint.w) : "",
		footprintH: def.footprint?.h != null ? String(def.footprint.h) : "",
		productionText: formatMapText(def.production),
		consumptionText: formatMapText(def.consumption),
		storageText: formatMapText(def.storage),
		roadDistanceMax:
			def.constraints?.road_distance_max != null
				? String(def.constraints.road_distance_max)
				: "",
		residents: def.residents != null ? String(def.residents) : "",
		happiness: def.happiness != null ? String(def.happiness) : "",
		color: def.appearance?.color ?? "",
		mark: def.appearance?.mark ?? "",
		requirements: (def.requirements ?? []).map(createRequirementDraft),
	};
}

function parseIntegerField(
	label: string,
	value: string,
	options?: { allowEmpty?: boolean; min?: number },
) {
	const trimmed = value.trim();
	if (!trimmed) {
		if (options?.allowEmpty) {
			return { value: undefined, issue: null as string | null };
		}
		return { value: undefined, issue: `${label} is required.` };
	}
	const parsed = Number(trimmed);
	if (!Number.isInteger(parsed)) {
		return { value: undefined, issue: `${label} must be an integer.` };
	}
	if (options?.min != null && parsed < options.min) {
		return {
			value: undefined,
			issue: `${label} must be at least ${options.min}.`,
		};
	}
	return { value: parsed, issue: null as string | null };
}

function parseMapText(label: string, text: string) {
	const trimmed = text.trim();
	const out: ResourceMap = {};
	if (!trimmed) {
		return { map: out, issue: null as string | null };
	}
	for (const rawLine of trimmed.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (!line) {
			continue;
		}
		const separator = line.indexOf(":");
		if (separator === -1) {
			return {
				map: out,
				issue: `${label} lines must use "resource: value".`,
			};
		}
		const key = line.slice(0, separator).trim();
		const valueText = line.slice(separator + 1).trim();
		if (!key) {
			return { map: out, issue: `${label} keys must not be empty.` };
		}
		const value = Number(valueText);
		if (!Number.isFinite(value)) {
			return {
				map: out,
				issue: `${label} value for "${key}" must be numeric.`,
			};
		}
		out[key] = value;
	}
	return { map: out, issue: null as string | null };
}

function normalizeKeyInput(value: string) {
	return value.trim().replace(/\s+/g, "_");
}

function buildDraftEvaluation(
	draft: EditorDraft | null,
	defs: BuildingDefs,
	selectedType: string | null,
): DraftEvaluation | null {
	if (!draft) {
		return null;
	}
	const normalizedKey = normalizeKeyInput(draft.key);
	const issues: string[] = [];
	const nextDef: BuildingDef = {};

	const footprintW = parseIntegerField("Footprint width", draft.footprintW, {
		allowEmpty: true,
		min: 1,
	});
	const footprintH = parseIntegerField("Footprint height", draft.footprintH, {
		allowEmpty: true,
		min: 1,
	});
	if (footprintW.issue) issues.push(footprintW.issue);
	if (footprintH.issue) issues.push(footprintH.issue);
	if (!!draft.footprintW.trim() !== !!draft.footprintH.trim()) {
		issues.push(
			"Footprint width and height must both be set or both be blank.",
		);
	}
	if (footprintW.value != null && footprintH.value != null) {
		nextDef.footprint = { w: footprintW.value, h: footprintH.value };
	}

	const production = parseMapText("Production", draft.productionText);
	const consumption = parseMapText("Consumption", draft.consumptionText);
	const storage = parseMapText("Storage", draft.storageText);
	for (const issue of [production.issue, consumption.issue, storage.issue]) {
		if (issue) issues.push(issue);
	}
	if (Object.keys(production.map).length > 0)
		nextDef.production = production.map;
	if (Object.keys(consumption.map).length > 0)
		nextDef.consumption = consumption.map;
	if (Object.keys(storage.map).length > 0) nextDef.storage = storage.map;

	const roadDistance = parseIntegerField(
		"Road distance max",
		draft.roadDistanceMax,
		{ allowEmpty: true, min: 0 },
	);
	if (roadDistance.issue) issues.push(roadDistance.issue);
	if (roadDistance.value != null) {
		nextDef.constraints = { road_distance_max: roadDistance.value };
	}

	const residents = parseIntegerField("Residents", draft.residents, {
		allowEmpty: true,
	});
	const happiness = parseIntegerField("Happiness", draft.happiness, {
		allowEmpty: true,
	});
	if (residents.issue) issues.push(residents.issue);
	if (happiness.issue) issues.push(happiness.issue);
	if (residents.value != null) nextDef.residents = residents.value;
	if (happiness.value != null) nextDef.happiness = happiness.value;

	if (draft.color.trim() || draft.mark.trim()) {
		nextDef.appearance = {};
		if (draft.color.trim()) nextDef.appearance.color = draft.color.trim();
		if (draft.mark.trim()) nextDef.appearance.mark = draft.mark.trim();
	}

	const requirements: BuildingRequirement[] = [];
	for (const [index, req] of draft.requirements.entries()) {
		const target = req.target.trim();
		const radius = parseIntegerField(
			`Requirement ${index + 1} radius`,
			req.radius,
			{ allowEmpty: false, min: 0 },
		);
		const value = parseIntegerField(
			`Requirement ${index + 1} value`,
			req.value,
			{
				allowEmpty: false,
			},
		);
		if (!target)
			issues.push(`Requirement ${index + 1} target must not be empty.`);
		if (radius.issue) issues.push(radius.issue);
		if (value.issue) issues.push(value.issue);
		if (target && radius.value != null && value.value != null) {
			requirements.push({
				type: req.type,
				target,
				radius: radius.value,
				operator: req.operator,
				value: value.value,
			});
		}
	}
	if (requirements.length > 0) nextDef.requirements = requirements;

	if (!normalizedKey) issues.push("Building key must not be empty.");
	if (
		selectedType &&
		normalizedKey &&
		normalizedKey !== selectedType &&
		Object.hasOwn(defs, normalizedKey)
	) {
		issues.push(`A building named "${normalizedKey}" already exists.`);
	}

	const availableKeys = Object.keys(defs).map((key) =>
		key === selectedType ? normalizedKey : key,
	);
	for (const issue of validateBuildingDef(
		normalizedKey,
		nextDef,
		availableKeys,
	)) {
		issues.push(issue.message);
	}

	return {
		normalizedKey,
		def: nextDef,
		issues: Array.from(new Set(issues)),
	};
}

function buildCountsView(
	result: OptimizerResult | null,
	defs: BuildingDefs | null,
	scope: "placed" | "enabled",
	sortBy: "count" | "type",
) {
	if (!result) return [];
	if (scope === "placed" || !defs) {
		return [...result.counts].sort((left, right) => {
			if (sortBy === "type") return left.type.localeCompare(right.type);
			if (right.count === left.count)
				return left.type.localeCompare(right.type);
			return right.count - left.count;
		});
	}
	const countMap = new Map(result.counts.map((entry) => [entry.type, entry]));
	const items: BuildingCount[] = Object.keys(defs).map((type) => {
		const current = countMap.get(type);
		return current ?? { type, count: 0, active: 0 };
	});
	return items.sort((left, right) => {
		if (sortBy === "type") return left.type.localeCompare(right.type);
		if (right.count === left.count) return left.type.localeCompare(right.type);
		return right.count - left.count;
	});
}

function formatTimestamp(value?: string) {
	if (!value) return "—";
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return value;
	return date.toLocaleTimeString();
}

export default function UrbekOptimizer() {
	const [width, setWidth] = useState(15);
	const [height, setHeight] = useState(15);
	const [defs, setDefs] = useState<BuildingDefs>(initialDefs);
	const [selectedType, setSelectedType] = useState<string | null>(
		Object.keys(initialDefs)[0] ?? null,
	);
	const [disabledTypes, setDisabledTypes] = useState<string[]>([]);
	const [editorDraft, setEditorDraft] = useState<EditorDraft | null>(
		selectedType
			? createEditorDraft(selectedType, initialDefs[selectedType])
			: null,
	);
	const [editorJson, setEditorJson] = useState(
		selectedType ? formatBuildingDraft(initialDefs[selectedType]) : "",
	);
	const [editorJsonError, setEditorJsonError] = useState<string | null>(null);
	const [editorMessage, setEditorMessage] = useState<string | null>(null);
	const [importJson, setImportJson] = useState("");
	const [importError, setImportError] = useState<string | null>(null);
	const [importMessage, setImportMessage] = useState<string | null>(null);
	const [displayedResult, setDisplayedResult] =
		useState<OptimizerResult | null>(null);
	const [displayedDefs, setDisplayedDefs] = useState<BuildingDefs | null>(null);
	const [runState, setRunState] = useState<OptimizeJobState | null>(null);
	const [runError, setRunError] = useState<string | null>(null);
	const [elapsed, setElapsed] = useState<number | null>(null);
	const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
	const [lastSuccessfulDefsSig, setLastSuccessfulDefsSig] = useState<
		string | null
	>(null);
	const [selectedResultAnchor, setSelectedResultAnchor] = useState<
		[number, number] | null
	>(null);
	const [countSort, setCountSort] = useState<"count" | "type">("count");
	const [countScope, setCountScope] = useState<"placed" | "enabled">("placed");
	const [exportMessage, setExportMessage] = useState<string | null>(null);
	const logRef = useRef<HTMLDivElement | null>(null);
	const runTokenRef = useRef(0);

	useEffect(() => {
		const keys = Object.keys(defs);
		if (keys.length === 0) {
			setSelectedType(null);
			setEditorDraft(null);
			setEditorJson("");
			return;
		}
		if (!selectedType || !Object.hasOwn(defs, selectedType)) {
			setSelectedType(keys[0]);
		}
	}, [defs, selectedType]);

	useEffect(() => {
		setDisabledTypes((current) =>
			current.filter((type) => Object.hasOwn(defs, type)),
		);
	}, [defs]);

	useEffect(() => {
		if (!selectedType || !Object.hasOwn(defs, selectedType)) {
			setEditorDraft(null);
			setEditorJson("");
			setEditorJsonError(null);
			setEditorMessage(null);
			return;
		}
		setEditorDraft(createEditorDraft(selectedType, defs[selectedType]));
		setEditorJson(formatBuildingDraft(defs[selectedType]));
		setEditorJsonError(null);
		setEditorMessage(null);
	}, [defs, selectedType]);

	useEffect(() => {
		if (logRef.current) {
			logRef.current.scrollTop = logRef.current.scrollHeight;
		}
	}, [displayedResult?.log]);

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

	const enabledDefs = useMemo<BuildingDefs>(() => {
		const disabled = new Set(disabledTypes);
		return Object.fromEntries(
			Object.entries(defs).filter(([type]) => !disabled.has(type)),
		);
	}, [defs, disabledTypes]);

	const defsValidation = useMemo(() => validateDefs(defs), [defs]);
	const editorEvaluation = useMemo(
		() => buildDraftEvaluation(editorDraft, defs, selectedType),
		[defs, editorDraft, selectedType],
	);
	const running =
		runState?.status === "queued" || runState?.status === "running";
	const pendingChanges =
		lastSuccessfulDefsSig != null &&
		serializeDefs(enabledDefs) !== lastSuccessfulDefsSig;
	const colorMap = useMemo(() => makeColorMap(defs), [defs]);
	const markMap = useMemo(() => makeMarkMap(defs), [defs]);
	const displayedGrid = displayedResult?.grid ?? null;
	const displayedStats = displayedResult?.stats ?? null;
	const displayedCounts = useMemo(
		() =>
			buildCountsView(displayedResult, displayedDefs, countScope, countSort),
		[countScope, countSort, displayedDefs, displayedResult],
	);
	const selectedAppearance =
		editorEvaluation && editorEvaluation.normalizedKey
			? resolveBuildingAppearance(
					{ ...defs, [editorEvaluation.normalizedKey]: editorEvaluation.def },
					editorEvaluation.normalizedKey,
				)
			: selectedType
				? resolveBuildingAppearance(defs, selectedType)
				: null;
	const selectedResultState = useMemo(() => {
		if (!displayedResult || !selectedResultAnchor) {
			return null;
		}
		return (
			displayedResult.buildingStates.find(
				(state) =>
					state.anchor[0] === selectedResultAnchor[0] &&
					state.anchor[1] === selectedResultAnchor[1],
			) ?? null
		);
	}, [displayedResult, selectedResultAnchor]);
	const selectedResultDef =
		selectedResultState && displayedDefs
			? (displayedDefs[selectedResultState.type] ?? null)
			: null;
	const runStatusText = runState?.status
		? runState.status[0].toUpperCase() + runState.status.slice(1)
		: "Idle";
	const usableTiles = displayedStats?.tiles ?? 0;

	function updateDraft(nextDraft: EditorDraft) {
		setEditorDraft(nextDraft);
		const nextEvaluation = buildDraftEvaluation(nextDraft, defs, selectedType);
		if (nextEvaluation) {
			setEditorJson(formatBuildingDraft(nextEvaluation.def));
			setEditorJsonError(null);
		}
		setEditorMessage(null);
	}

	function updateDraftField<K extends keyof EditorDraft>(
		key: K,
		value: EditorDraft[K],
	) {
		if (!editorDraft) {
			return;
		}
		updateDraft({ ...editorDraft, [key]: value });
	}

	function updateRequirement(
		index: number,
		key: keyof RequirementDraft,
		value: RequirementDraft[keyof RequirementDraft],
	) {
		if (!editorDraft) {
			return;
		}
		updateDraft({
			...editorDraft,
			requirements: editorDraft.requirements.map((current, currentIndex) =>
				currentIndex === index ? { ...current, [key]: value } : current,
			),
		});
	}

	function addRequirement() {
		if (!editorDraft) {
			return;
		}
		updateDraft({
			...editorDraft,
			requirements: [
				...editorDraft.requirements,
				{
					type: "count",
					target: "",
					radius: "0",
					operator: ">=",
					value: "1",
				},
			],
		});
	}

	function removeRequirement(index: number) {
		if (!editorDraft) {
			return;
		}
		updateDraft({
			...editorDraft,
			requirements: editorDraft.requirements.filter(
				(_, currentIndex) => currentIndex !== index,
			),
		});
	}

	function handleEditorJsonChange(value: string) {
		setEditorJson(value);
		if (!editorDraft) {
			return;
		}
		try {
			const parsed = JSON.parse(value) as unknown;
			const normalized = normalizeDefsInput({ draft: parsed });
			if (!normalized) {
				throw new Error("Building JSON must be an object.");
			}
			setEditorDraft(createEditorDraft(editorDraft.key, normalized.draft));
			setEditorJsonError(null);
			setEditorMessage(null);
		} catch (error) {
			setEditorJsonError(
				error instanceof Error ? error.message : "Invalid building JSON.",
			);
		}
	}

	function handleApplyDraft() {
		if (!selectedType || !editorEvaluation) {
			return;
		}
		if (editorJsonError || editorEvaluation.issues.length > 0) {
			setEditorMessage(
				editorEvaluation.issues[0] ??
					editorJsonError ??
					"Resolve editor validation errors before applying.",
			);
			return;
		}
		setDefs((current) =>
			Object.fromEntries(
				Object.entries(current).map(([key, value]) =>
					key === selectedType
						? [
								editorEvaluation.normalizedKey,
								cloneBuildingDef(editorEvaluation.def),
							]
						: [key, value],
				),
			),
		);
		setDisabledTypes((current) =>
			current
				.map((type) =>
					type === selectedType ? editorEvaluation.normalizedKey : type,
				)
				.sort(),
		);
		setSelectedType(editorEvaluation.normalizedKey);
		setEditorMessage("Draft applied.");
	}

	function handleResetDraft() {
		if (!selectedType || !Object.hasOwn(defs, selectedType)) {
			return;
		}
		setEditorDraft(createEditorDraft(selectedType, defs[selectedType]));
		setEditorJson(formatBuildingDraft(defs[selectedType]));
		setEditorJsonError(null);
		setEditorMessage("Draft reset.");
	}

	function handleAddBuilding() {
		const nextType = createUniqueBuildingKey(defs);
		setDefs((current) => ({
			...current,
			[nextType]: createEmptyBuildingDef(),
		}));
		setDisabledTypes((current) => current.filter((type) => type !== nextType));
		setSelectedType(nextType);
	}

	function handleDuplicateBuilding() {
		if (!selectedType || !Object.hasOwn(defs, selectedType)) {
			return;
		}
		const nextType = createUniqueBuildingKey(defs, `${selectedType}_copy`);
		setDefs((current) => ({
			...current,
			[nextType]: cloneBuildingDef(defs[selectedType]),
		}));
		setSelectedType(nextType);
		setEditorMessage("Building duplicated.");
	}

	function handleDeleteBuilding() {
		if (!selectedType || !Object.hasOwn(defs, selectedType)) {
			return;
		}
		const remainingKeys = Object.keys(defs).filter(
			(key) => key !== selectedType,
		);
		setDefs((current) =>
			Object.fromEntries(
				Object.entries(current).filter(([key]) => key !== selectedType),
			),
		);
		setDisabledTypes((current) =>
			current.filter((type) => type !== selectedType),
		);
		setSelectedType(remainingKeys[0] ?? null);
	}

	async function handleExportDefs() {
		const payload = formatDefsExport(defs);
		setImportJson(payload);
		try {
			await navigator.clipboard.writeText(payload);
			setExportMessage("Definitions copied to clipboard.");
		} catch {
			setExportMessage(
				"Definitions prepared below. Clipboard copy was unavailable.",
			);
		}
	}

	function handleImportDefs() {
		try {
			const parsed = JSON.parse(importJson) as unknown;
			const normalized = normalizeDefsInput(parsed);
			if (!normalized) {
				throw new Error(
					"Imported JSON must be an object or { buildings } object.",
				);
			}
			const issues = validateDefs(normalized);
			if (issues.length > 0) {
				throw new Error(
					issues[0]?.message ?? "Imported definitions are invalid.",
				);
			}
			setDefs(normalized);
			setDisabledTypes((current) =>
				current.filter((type) => Object.hasOwn(normalized, type)),
			);
			setSelectedType((current) =>
				current && Object.hasOwn(normalized, current)
					? current
					: (Object.keys(normalized)[0] ?? null),
			);
			setImportError(null);
			setImportMessage(`Imported ${Object.keys(normalized).length} buildings.`);
		} catch (error) {
			setImportError(
				error instanceof Error
					? error.message
					: "Failed to import definitions.",
			);
			setImportMessage(null);
		}
	}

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

	const cellSize = displayedGrid
		? Math.max(
				6,
				Math.min(
					26,
					Math.floor(
						Math.min(560 / displayedGrid[0].length, 500 / displayedGrid.length),
					),
				),
			)
		: 20;

	const gridVars = displayedGrid
		? assignInlineVars({
				[styles.cellAreaWidthVar]: `${displayedGrid[0].length * cellSize}px`,
				[styles.cellAreaHeightVar]: `${displayedGrid.length * cellSize}px`,
			})
		: undefined;

	const selectedTypeLabel = (editorDraft?.key || selectedType || "").replace(
		/_/g,
		" ",
	);

	return (
		<div className={`${themeClass} ${styles.app}`}>
			<div className={styles.header}>
				<h1 className={styles.title}>URBEK LAYOUT OPTIMIZER</h1>
				<div className={styles.subtitle}>
					Go-backed optimization · Draft-safe building editor
				</div>
			</div>

			<div className={styles.controls}>
				<Lab text="W">
					<NI value={width} onChange={setWidth} min={1} max={48} />
				</Lab>
				<Lab text="H">
					<NI value={height} onChange={setHeight} min={1} max={48} />
				</Lab>
				<Btn
					onClick={() => void handleRun()}
					// disabled={running || defsValidation.length > 0}
					bg="#2563eb"
				>
					{running ? "Running…" : "Optimize"}
				</Btn>
				<Btn
					onClick={() => {
						setDisplayedResult(null);
						setDisplayedDefs(null);
						setRunState(null);
						setRunError(null);
						setElapsed(null);
						setSelectedResultAnchor(null);
					}}
					bg="#374151"
				>
					Clear results
				</Btn>
				{elapsed != null && (
					<span className={styles.elapsed}>
						{elapsed < 1000
							? `${elapsed.toFixed(0)}ms`
							: `${(elapsed / 1000).toFixed(1)}s`}
					</span>
				)}
				{pendingChanges && (
					<span className={styles.pendingBadge}>Pending changes</span>
				)}
			</div>

			<div className={styles.statusCard}>
				<div className={styles.statusRow}>
					<span className={styles.statusLabel}>Run</span>
					<span className={styles.statusValue}>{runStatusText}</span>
				</div>
				<div className={styles.statusRow}>
					<span className={styles.statusLabel}>Job</span>
					<span className={styles.statusValue}>
						{runState?.jobId ? runState.jobId.slice(0, 8) : "—"}
					</span>
				</div>
				<div className={styles.statusRow}>
					<span className={styles.statusLabel}>Started</span>
					<span className={styles.statusValue}>
						{formatTimestamp(runState?.startedAt)}
					</span>
				</div>
				<div className={styles.statusRow}>
					<span className={styles.statusLabel}>Finished</span>
					<span className={styles.statusValue}>
						{formatTimestamp(runState?.finishedAt)}
					</span>
				</div>
			</div>

			{defsValidation.length > 0 && (
				<div className={styles.errorText}>
					Defs: {defsValidation[0]?.message} ({defsValidation.length} issue
					{defsValidation.length === 1 ? "" : "s"})
				</div>
			)}
			{runError && <div className={styles.errorText}>Run: {runError}</div>}

			<div className={styles.content}>
				<div className={styles.gridColumn}>
					{displayedGrid ? (
						<div className={styles.gridBoard} style={gridVars}>
							{displayedGrid.flatMap((row, r) =>
								row.map((cell, c) => {
									const selected =
										selectedResultAnchor != null &&
										cell != null &&
										cell.anchor[0] === selectedResultAnchor[0] &&
										cell.anchor[1] === selectedResultAnchor[1];
									const muted =
										selectedResultAnchor != null &&
										(!cell ||
											cell.anchor[0] !== selectedResultAnchor[0] ||
											cell.anchor[1] !== selectedResultAnchor[1]);
									const isAnchor =
										cell != null &&
										cell.anchor[0] === r &&
										cell.anchor[1] === c;
									const cellVars = assignInlineVars({
										[styles.cellLeftVar]: `${c * cellSize}px`,
										[styles.cellTopVar]: `${r * cellSize}px`,
										[styles.cellWidthVar]: `${cellSize - (cellSize > 10 ? 1 : 0)}px`,
										[styles.cellHeightVar]: `${cellSize - (cellSize > 10 ? 1 : 0)}px`,
										[styles.cellRadiusVar]: cellSize > 14 ? "2px" : "0px",
										[styles.cellColorVar]: cell
											? colorMap[cell.type] || "#e74c3c"
											: vars.colors.emptyTile,
									});

									return (
										<button
											key={`${r}-${c}`}
											type="button"
											onClick={() => {
												if (cell && cell.type !== "road") {
													setSelectedResultAnchor(cell.anchor);
												}
											}}
											className={styles.gridCellButton}
											style={{
												opacity: muted ? 0.8 : 1,
												boxShadow: selected
													? "0 0 0 2px rgba(248,240,228,0.9), 0 0 0 4px rgba(96,165,250,0.55)"
													: undefined,
											}}
										>
											<div className={styles.gridCell} style={cellVars}>
												{cell && isAnchor && (
													<span
														className={styles.gridCellMark}
														style={{
															fontSize: `${Math.max(8, cellSize * 0.5)}px`,
														}}
													>
														{markMap[cell.type].slice(0, 2)}
													</span>
												)}
											</div>
										</button>
									);
								}),
							)}
						</div>
					) : (
						<div className={styles.emptyState}>Press Optimize</div>
					)}
				</div>

				<div className={styles.sidebar}>
					<Panel title="Buildings">
						<div className={styles.actionsRow}>
							<Btn onClick={handleAddBuilding} bg="#1f6f4a">
								Add
							</Btn>
							<Btn
								onClick={() => setDisabledTypes([])}
								bg="#1f6f4a"
								disabled={disabledTypes.length === 0}
							>
								Enable all
							</Btn>
							<Btn
								onClick={() => setDisabledTypes(Object.keys(defs))}
								bg="#7c2d12"
								disabled={Object.keys(enabledDefs).length === 0}
							>
								Disable all
							</Btn>
						</div>
						<div className={styles.buildingList}>
							{Object.keys(defs).map((type) => {
								const def = defs[type];
								const disabled = disabledTypes.includes(type);
								const { w, h } = getFootprint(defs, type);
								const prod = def.production
									? Object.entries(def.production)
											.map(([k, v]) => `+${v} ${k}`)
											.join(", ")
									: "—";
								const nReqs = (def.requirements || []).filter(
									(req) => req.type === "count",
								).length;
								const appearance = resolveBuildingAppearance(defs, type);
								return (
									<button
										key={type}
										type="button"
										className={`${styles.legendRow} ${styles.legendButton} ${disabled ? styles.legendRowDisabled : ""} ${selectedType === type ? styles.legendRowSelected : ""}`}
										onClick={() => setSelectedType(type)}
									>
										<input
											type="checkbox"
											checked={!disabled}
											onChange={() =>
												setDisabledTypes((current) =>
													current.includes(type)
														? current.filter((item) => item !== type)
														: [...current, type].sort(),
												)
											}
											onClick={(event) => event.stopPropagation()}
											className={styles.checkbox}
										/>
										<div
											className={styles.colorSwatch}
											style={assignInlineVars({
												[styles.dynamicColorVar]: appearance.color,
											})}
										/>
										<span className={styles.markBadge}>
											{appearance.mark.slice(0, 2)}
										</span>
										<span className={styles.legendName}>
											{type.replace(/_/g, " ")}
										</span>
										{disabled && <span className={styles.legendOff}>off</span>}
										{w > 1 && (
											<span className={styles.legendSize}>
												{w}×{h}
											</span>
										)}
										<span className={styles.legendProduction}>{prod}</span>
										{nReqs > 0 && (
											<span className={styles.legendRequirements}>
												{nReqs}r
											</span>
										)}
									</button>
								);
							})}
						</div>
						<div className={styles.legendRow}>
							<div
								className={styles.colorSwatch}
								style={assignInlineVars({
									[styles.dynamicColorVar]: colorMap.road,
								})}
							/>
							<span className={styles.markBadge}>{markMap.road}</span>
							<span className={styles.roadLabel}>road</span>
						</div>
					</Panel>

					{displayedStats && (
						<Panel title="Production">
							<Row l="Score" v={displayedResult?.score ?? 0} clr="#60a5fa" />
							<Row l="Active" v={displayedStats.active} clr="#22c55e" />
							<Row l="Road tiles" v={displayedStats.roadTiles} clr="#f59e0b" />
							{displayedStats.residents > 0 && (
								<Row l="Residents" v={displayedStats.residents} clr="#60a5fa" />
							)}
							{displayedStats.happiness > 0 && (
								<Row l="Happiness" v={displayedStats.happiness} clr="#fbbf24" />
							)}
							<div className={styles.resourceSection}>
								<div className={styles.resourceHeader}>
									Resource · Total (per tile)
								</div>
								{getAllRes(displayedStats).map(({ key, net }) => (
									<div key={key} className={styles.statRow}>
										<span className={styles.statKey}>{key}</span>
										<span>
											<span
												className={
													net >= 0
														? styles.netValue.positive
														: styles.netValue.negative
												}
											>
												{net}
											</span>
											<span className={styles.perTile}>
												{" "}
												({(net / Math.max(1, usableTiles)).toFixed(1)}/t)
											</span>
										</span>
									</div>
								))}
							</div>
						</Panel>
					)}

					{selectedResultState && (
						<Panel title="Selected Result">
							<div className={styles.resultInspector}>
								<div className={styles.statusRow}>
									<span className={styles.statusLabel}>Type</span>
									<span className={styles.statusValue}>
										{selectedResultState.type.replace(/_/g, " ")}
									</span>
								</div>
								<div className={styles.statusRow}>
									<span className={styles.statusLabel}>Anchor</span>
									<span className={styles.statusValue}>
										({selectedResultState.anchor[0]},
										{selectedResultState.anchor[1]})
									</span>
								</div>
								<div className={styles.statusRow}>
									<span className={styles.statusLabel}>Footprint</span>
									<span className={styles.statusValue}>
										{selectedResultState.footprint.w}×
										{selectedResultState.footprint.h}
									</span>
								</div>
								<div className={styles.statusRow}>
									<span className={styles.statusLabel}>Active</span>
									<span className={styles.statusValue}>
										{selectedResultState.active ? "yes" : "no"}
									</span>
								</div>
								{selectedResultDef && (
									<>
										<div className={styles.resourceHeader}>Production</div>
										<pre className={styles.mapPreview}>
											{formatMapText(selectedResultDef.production) || "—"}
										</pre>
										<div className={styles.resourceHeader}>Consumption</div>
										<pre className={styles.mapPreview}>
											{formatMapText(selectedResultDef.consumption) || "—"}
										</pre>
										<div className={styles.resourceHeader}>Storage</div>
										<pre className={styles.mapPreview}>
											{formatMapText(selectedResultDef.storage) || "—"}
										</pre>
										<div className={styles.statusRow}>
											<span className={styles.statusLabel}>Residents</span>
											<span className={styles.statusValue}>
												{selectedResultDef.residents ?? 0}
											</span>
										</div>
										<div className={styles.statusRow}>
											<span className={styles.statusLabel}>Happiness</span>
											<span className={styles.statusValue}>
												{selectedResultDef.happiness ?? 0}
											</span>
										</div>
									</>
								)}
							</div>
						</Panel>
					)}

					{displayedResult && (
						<Panel title="Counts">
							<div className={styles.filterRow}>
								<label className={styles.inlineLabel}>
									View
									<select
										value={countScope}
										onChange={(event) =>
											setCountScope(event.target.value as "placed" | "enabled")
										}
										className={styles.selectInput}
									>
										<option value="placed">Placed only</option>
										<option value="enabled">All enabled</option>
									</select>
								</label>
								<label className={styles.inlineLabel}>
									Sort
									<select
										value={countSort}
										onChange={(event) =>
											setCountSort(event.target.value as "count" | "type")
										}
										className={styles.selectInput}
									>
										<option value="count">Count</option>
										<option value="type">Type</option>
									</select>
								</label>
							</div>
							{displayedCounts.map(({ type, count, active }) => (
								<div key={type} className={styles.legendRow}>
									<button
										type="button"
										onClick={() => {
											const target = displayedResult.buildingStates.find(
												(state) => state.type === type,
											);
											if (target) {
												setSelectedResultAnchor(target.anchor);
											}
										}}
										className={styles.countButton}
									>
										<span
											className={styles.countsType}
											style={assignInlineVars({
												[styles.dynamicColorVar]: displayedDefs
													? resolveBuildingAppearance(displayedDefs, type).color
													: (colorMap[type] ?? vars.colors.textMuted),
											})}
										>
											{type.replace(/_/g, " ")} [
											{displayedDefs
												? resolveBuildingAppearance(displayedDefs, type).mark
												: (markMap[type] ?? "?")}
											]
										</span>
									</button>
									<span>
										<span className={styles.countsActive}>{active}</span>
										<span className={styles.countsTotal}>/{count}</span>
									</span>
								</div>
							))}
						</Panel>
					)}

					{displayedResult?.log.length ? (
						<Panel title="Log">
							<div ref={logRef} className={styles.log}>
								{displayedResult.log.map((line, index) => (
									<div
										key={`${index}-${line}`}
										className={styles.logLine}
										style={assignInlineVars({
											[styles.dynamicColorVar]: line.includes("->")
												? vars.colors.textStrong
												: vars.colors.textDim,
										})}
									>
										{line}
									</div>
								))}
							</div>
						</Panel>
					) : null}
				</div>

				<div className={styles.editorColumn}>
					<Panel title="Selected Building">
						{editorDraft && selectedAppearance ? (
							<>
								<div className={styles.editorHeader}>
									<div
										className={styles.editorPreview}
										style={assignInlineVars({
											[styles.dynamicColorVar]: selectedAppearance.color,
										})}
									>
										<span className={styles.editorPreviewMark}>
											{selectedAppearance.mark.slice(0, 2)}
										</span>
									</div>
									<div className={styles.editorHeaderText}>
										<div className={styles.editorTitle}>
											{selectedTypeLabel || "New building"}
										</div>
										<div className={styles.editorHint}>
											Apply commits the draft. JSON is an advanced editor.
										</div>
									</div>
								</div>

								<div className={styles.editorFieldGrid}>
									<label className={styles.fieldLabel}>
										Key
										<input
											value={editorDraft.key}
											onChange={(event) =>
												updateDraftField("key", event.target.value)
											}
											className={styles.textInput}
										/>
									</label>
									<label className={styles.fieldLabel}>
										Road Distance Max
										<input
											value={editorDraft.roadDistanceMax}
											onChange={(event) =>
												updateDraftField("roadDistanceMax", event.target.value)
											}
											className={styles.textInput}
											placeholder="blank or 0+"
										/>
									</label>
									<label className={styles.fieldLabel}>
										Footprint W
										<input
											value={editorDraft.footprintW}
											onChange={(event) =>
												updateDraftField("footprintW", event.target.value)
											}
											className={styles.textInput}
											placeholder="1"
										/>
									</label>
									<label className={styles.fieldLabel}>
										Footprint H
										<input
											value={editorDraft.footprintH}
											onChange={(event) =>
												updateDraftField("footprintH", event.target.value)
											}
											className={styles.textInput}
											placeholder="1"
										/>
									</label>
									<label className={styles.fieldLabel}>
										Residents
										<input
											value={editorDraft.residents}
											onChange={(event) =>
												updateDraftField("residents", event.target.value)
											}
											className={styles.textInput}
											placeholder="0"
										/>
									</label>
									<label className={styles.fieldLabel}>
										Happiness
										<input
											value={editorDraft.happiness}
											onChange={(event) =>
												updateDraftField("happiness", event.target.value)
											}
											className={styles.textInput}
											placeholder="0"
										/>
									</label>
									<label className={styles.fieldLabel}>
										Color
										<input
											value={editorDraft.color}
											onChange={(event) =>
												updateDraftField("color", event.target.value)
											}
											className={styles.textInput}
											placeholder="#27ae60 or hsl(...)"
										/>
									</label>
									<label className={styles.fieldLabel}>
										Mark
										<input
											value={editorDraft.mark}
											onChange={(event) =>
												updateDraftField("mark", event.target.value)
											}
											className={styles.textInput}
											placeholder="emoji or short label"
											maxLength={8}
										/>
									</label>
								</div>

								<div className={styles.resourceEditorGrid}>
									<label className={styles.fieldLabel}>
										Production
										<textarea
											value={editorDraft.productionText}
											onChange={(event) =>
												updateDraftField("productionText", event.target.value)
											}
											className={styles.smallTextarea}
											placeholder={"food: 14\nwork: -5"}
										/>
									</label>
									<label className={styles.fieldLabel}>
										Consumption
										<textarea
											value={editorDraft.consumptionText}
											onChange={(event) =>
												updateDraftField("consumptionText", event.target.value)
											}
											className={styles.smallTextarea}
											placeholder="work: 5"
										/>
									</label>
									<label className={styles.fieldLabel}>
										Storage
										<textarea
											value={editorDraft.storageText}
											onChange={(event) =>
												updateDraftField("storageText", event.target.value)
											}
											className={styles.smallTextarea}
											placeholder="food: 100"
										/>
									</label>
								</div>

								<div className={styles.resourceHeader}>Requirements</div>
								<div className={styles.requirementList}>
									{editorDraft.requirements.map((req, index) => (
										<div key={index} className={styles.requirementCard}>
											<div className={styles.editorFieldGrid}>
												<label className={styles.fieldLabel}>
													Type
													<select
														value={req.type}
														onChange={(event) =>
															updateRequirement(
																index,
																"type",
																event.target.value as RequirementDraft["type"],
															)
														}
														className={styles.selectInput}
													>
														<option value="count">count</option>
														<option value="environment">environment</option>
													</select>
												</label>
												<label className={styles.fieldLabel}>
													Target
													<input
														value={req.target}
														onChange={(event) =>
															updateRequirement(
																index,
																"target",
																event.target.value,
															)
														}
														className={styles.textInput}
													/>
												</label>
												<label className={styles.fieldLabel}>
													Radius
													<input
														value={req.radius}
														onChange={(event) =>
															updateRequirement(
																index,
																"radius",
																event.target.value,
															)
														}
														className={styles.textInput}
													/>
												</label>
												<label className={styles.fieldLabel}>
													Operator
													<select
														value={req.operator}
														onChange={(event) =>
															updateRequirement(
																index,
																"operator",
																event.target
																	.value as RequirementDraft["operator"],
															)
														}
														className={styles.selectInput}
													>
														{requirementOperators.map((operator) => (
															<option key={operator} value={operator}>
																{operator}
															</option>
														))}
													</select>
												</label>
												<label className={styles.fieldLabel}>
													Value
													<input
														value={req.value}
														onChange={(event) =>
															updateRequirement(
																index,
																"value",
																event.target.value,
															)
														}
														className={styles.textInput}
													/>
												</label>
											</div>
											<div className={styles.editorActions}>
												<Btn
													onClick={() => removeRequirement(index)}
													bg="#7c2d12"
												>
													Remove requirement
												</Btn>
											</div>
										</div>
									))}
								</div>

								<div className={styles.actionsRow}>
									<Btn onClick={addRequirement} bg="#374151">
										Add requirement
									</Btn>
									<Btn onClick={handleApplyDraft} bg="#1f6f4a">
										Apply
									</Btn>
									<Btn onClick={handleResetDraft} bg="#4b5563">
										Reset
									</Btn>
									<Btn onClick={handleDuplicateBuilding} bg="#374151">
										Duplicate
									</Btn>
									<Btn onClick={handleDeleteBuilding} bg="#7c2d12">
										Delete
									</Btn>
								</div>

								<label className={styles.fieldLabel}>
									JSON
									<textarea
										value={editorJson}
										onChange={(event) =>
											handleEditorJsonChange(event.target.value)
										}
										className={styles.textarea}
										placeholder="Edit the selected building JSON"
									/>
								</label>

								{editorJsonError && (
									<div className={styles.errorText}>
										JSON: {editorJsonError}
									</div>
								)}
								{editorEvaluation && editorEvaluation.issues.length > 0 && (
									<div className={styles.errorText}>
										Editor: {editorEvaluation.issues[0]} (
										{editorEvaluation.issues.length} issue
										{editorEvaluation.issues.length === 1 ? "" : "s"})
									</div>
								)}
								{editorMessage && (
									<div className={styles.infoText}>{editorMessage}</div>
								)}
							</>
						) : (
							<div className={styles.emptyEditor}>
								Select or add a building to edit its configuration.
							</div>
						)}
					</Panel>

					<Panel title="Import / Export">
						<div className={styles.actionsRow}>
							<Btn onClick={() => void handleExportDefs()} bg="#374151">
								Export defs
							</Btn>
							<Btn onClick={handleImportDefs} bg="#1f6f4a">
								Import defs
							</Btn>
						</div>
						{exportMessage && (
							<div className={styles.infoText}>{exportMessage}</div>
						)}
						{importMessage && (
							<div className={styles.infoText}>{importMessage}</div>
						)}
						{importError && (
							<div className={styles.errorText}>{importError}</div>
						)}
						<label className={styles.fieldLabel}>
							Definitions JSON
							<textarea
								value={importJson}
								onChange={(event) => {
									setImportJson(event.target.value);
									setImportError(null);
									setImportMessage(null);
								}}
								className={styles.textarea}
								placeholder='Paste defs JSON or {"buildings": {...}}'
							/>
						</label>
					</Panel>
				</div>
			</div>
		</div>
	);
}
