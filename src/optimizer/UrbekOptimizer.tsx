import { useEffect, useMemo, useState } from "react";
import { BuildingEditor } from "./components/BuildingEditor";
import { BuildingList } from "./components/BuildingList";
import { GridView } from "./components/GridView";
import { ImportExport } from "./components/ImportExport";
import { ResultsPanel } from "./components/ResultsPanel";
import { Btn, Lab, NI } from "./components";
import {
	cloneBuildingDef,
	createEmptyBuildingDef,
	createUniqueBuildingKey,
	normalizeDefsInput,
	validateDefs,
} from "./config";
import DEFAULT_DEFS from "./defs";
import { useOptimizationJob } from "./hooks/useOptimizationJob";
import { themeClass } from "./theme.css";
import type { BuildingDef, BuildingDefs } from "./types";
import * as styles from "./UrbekOptimizer.css";
import { formatTimestamp, makeColorMap, makeMarkMap } from "./view-model";

const initialDefs = normalizeDefsInput(DEFAULT_DEFS) ?? {};

export default function UrbekOptimizer() {
	const [width, setWidth] = useState(15);
	const [height, setHeight] = useState(15);
	const [defs, setDefs] = useState<BuildingDefs>(initialDefs);
	const [selectedType, setSelectedType] = useState<string | null>(
		Object.keys(initialDefs)[0] ?? null,
	);
	const [disabledTypes, setDisabledTypes] = useState<string[]>([]);
	const [countSort, setCountSort] = useState<"count" | "type">("count");
	const [countScope, setCountScope] = useState<"placed" | "enabled">("placed");

	useEffect(() => {
		const keys = Object.keys(defs);
		if (keys.length === 0) {
			setSelectedType(null);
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

	const enabledDefs = useMemo<BuildingDefs>(() => {
		const disabled = new Set(disabledTypes);
		return Object.fromEntries(
			Object.entries(defs).filter(([type]) => !disabled.has(type)),
		);
	}, [defs, disabledTypes]);

	const defsValidation = useMemo(() => validateDefs(defs), [defs]);
	const colorMap = useMemo(() => makeColorMap(defs), [defs]);
	const markMap = useMemo(() => makeMarkMap(defs), [defs]);

	const {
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
	} = useOptimizationJob({ width, height, enabledDefs, defsValidation });

	function handleSave(prevKey: string, nextKey: string, def: BuildingDef) {
		setDefs((current) =>
			Object.fromEntries(
				Object.entries(current).map(([key, value]) =>
					key === prevKey ? [nextKey, cloneBuildingDef(def)] : [key, value],
				),
			),
		);
		setDisabledTypes((current) =>
			current.map((type) => (type === prevKey ? nextKey : type)).sort(),
		);
		setSelectedType(nextKey);
	}

	function handleDelete(key: string) {
		const remainingKeys = Object.keys(defs).filter((k) => k !== key);
		setDefs((current) =>
			Object.fromEntries(
				Object.entries(current).filter(([k]) => k !== key),
			),
		);
		setDisabledTypes((current) => current.filter((type) => type !== key));
		setSelectedType(remainingKeys[0] ?? null);
	}

	function handleDuplicate(key: string) {
		const nextType = createUniqueBuildingKey(defs, `${key}_copy`);
		setDefs((current) => ({
			...current,
			[nextType]: cloneBuildingDef(defs[key]),
		}));
		setSelectedType(nextType);
	}

	function handleAdd() {
		const nextType = createUniqueBuildingKey(defs);
		setDefs((current) => ({
			...current,
			[nextType]: createEmptyBuildingDef(),
		}));
		setDisabledTypes((current) => current.filter((type) => type !== nextType));
		setSelectedType(nextType);
	}

	function handleToggle(type: string) {
		setDisabledTypes((current) =>
			current.includes(type)
				? current.filter((item) => item !== type)
				: [...current, type].sort(),
		);
	}

	function handleImportDefs(normalized: BuildingDefs) {
		setDefs(normalized);
		setDisabledTypes((current) =>
			current.filter((type) => Object.hasOwn(normalized, type)),
		);
		setSelectedType((current) =>
			current && Object.hasOwn(normalized, current)
				? current
				: (Object.keys(normalized)[0] ?? null),
		);
	}

	const runStatusText = runState?.status
		? runState.status[0].toUpperCase() + runState.status.slice(1)
		: "Idle";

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
				<Btn onClick={handleClear} bg="#374151">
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
				<GridView
					grid={displayedResult?.grid ?? null}
					colorMap={colorMap}
					markMap={markMap}
					selectedAnchor={selectedResultAnchor}
					onSelectAnchor={setSelectedResultAnchor}
				/>

				<div className={styles.sidebar}>
					<BuildingList
						defs={defs}
						disabledTypes={disabledTypes}
						selectedType={selectedType}
						enabledDefs={enabledDefs}
						colorMap={colorMap}
						markMap={markMap}
						onSelect={setSelectedType}
						onAdd={handleAdd}
						onToggle={handleToggle}
						onEnableAll={() => setDisabledTypes([])}
						onDisableAll={() => setDisabledTypes(Object.keys(defs))}
					/>
					<ResultsPanel
						displayedResult={displayedResult}
						displayedDefs={displayedDefs}
						colorMap={colorMap}
						markMap={markMap}
						selectedAnchor={selectedResultAnchor}
						onSelectAnchor={setSelectedResultAnchor}
						countSort={countSort}
						countScope={countScope}
						onCountSortChange={setCountSort}
						onCountScopeChange={setCountScope}
					/>
				</div>

				<div className={styles.editorColumn}>
					<BuildingEditor
						selectedType={selectedType}
						defs={defs}
						onSave={handleSave}
						onDelete={handleDelete}
						onDuplicate={handleDuplicate}
					/>
					<ImportExport defs={defs} onImport={handleImportDefs} />
				</div>
			</div>
		</div>
	);
}
