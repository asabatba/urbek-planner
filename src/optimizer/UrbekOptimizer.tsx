import { useEffect, useMemo, useRef, useState } from "react";
import { createOptimizationJob, waitForOptimizationResult } from "./api";
import { Btn, Lab, NI, Panel, Row } from "./components";
import {
	cloneBuildingDef,
	createEmptyBuildingDef,
	createUniqueBuildingKey,
	normalizeDefsInput,
	resolveBuildingAppearance,
} from "./config";
import DEFAULT_DEFS from "./defs";
import { assignInlineVars } from "./inline-vars";
import { themeClass, vars } from "./theme.css";
import type {
	BuildingCount,
	BuildingDef,
	BuildingDefs,
	Grid,
	HoveredCell,
	Stats,
} from "./types";
import * as styles from "./UrbekOptimizer.css";
import {
	getAllRes,
	getFootprint,
	makeColorMap,
	makeMarkMap,
} from "./view-model";

function parseBuildingDraft(value: string): BuildingDef {
	const parsed: unknown = JSON.parse(value);
	const normalized = normalizeDefsInput({ draft: parsed });
	if (!normalized) {
		throw new Error("Building JSON must be an object.");
	}
	return normalized.draft;
}

function formatBuildingDraft(def: BuildingDef) {
	return JSON.stringify(def, null, 2);
}

const initialDefs = normalizeDefsInput(DEFAULT_DEFS) ?? {};

export default function UrbekOptimizer() {
	const [width, setWidth] = useState(15);
	const [height, setHeight] = useState(15);
	const [grid, setGrid] = useState<Grid | null>(null);
	const [stats, setStats] = useState<Stats | null>(null);
	const [counts, setCounts] = useState<BuildingCount[]>([]);
	const [running, setRunning] = useState(false);
	const [logLines, setLogLines] = useState<string[]>([]);
	const [hovered, setHovered] = useState<HoveredCell | null>(null);
	const [defs, setDefs] = useState<BuildingDefs>(initialDefs);
	const [selectedType, setSelectedType] = useState<string | null>(
		Object.keys(initialDefs)[0] ?? null,
	);
	const [disabledTypes, setDisabledTypes] = useState<string[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [editorError, setEditorError] = useState<string | null>(null);
	const [elapsed, setElapsed] = useState<number | null>(null);
	const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
	const [editorTypeDraft, setEditorTypeDraft] = useState("");
	const [editorJson, setEditorJson] = useState("");
	const logRef = useRef<HTMLDivElement | null>(null);
	const previousSelectedTypeRef = useRef<string | null>(null);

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

	useEffect(() => {
		if (!selectedType || !Object.hasOwn(defs, selectedType)) {
			setEditorTypeDraft("");
			setEditorJson("");
			setEditorError(null);
			previousSelectedTypeRef.current = selectedType;
			return;
		}
		if (previousSelectedTypeRef.current === selectedType) {
			return;
		}
		setEditorTypeDraft(selectedType);
		setEditorJson(formatBuildingDraft(defs[selectedType]));
		setEditorError(null);
		previousSelectedTypeRef.current = selectedType;
	}, [defs, selectedType]);

	const enabledDefs = useMemo<BuildingDefs>(() => {
		const disabled = new Set(disabledTypes);
		return Object.fromEntries(
			Object.entries(defs).filter(([type]) => !disabled.has(type)),
		);
	}, [defs, disabledTypes]);

	const colorMap = useMemo(() => makeColorMap(defs), [defs]);
	const markMap = useMemo(() => makeMarkMap(defs), [defs]);

	useEffect(() => {
		if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
	}, [logLines]);

	useEffect(() => {
		if (!running || runStartedAt == null) return;
		const id = window.setInterval(() => {
			setElapsed(performance.now() - runStartedAt);
		}, 100);
		return () => window.clearInterval(id);
	}, [running, runStartedAt]);

	const handleRun = async () => {
		const startedAt = performance.now();
		setRunning(true);
		setError(null);
		setRunStartedAt(startedAt);
		setElapsed(0);
		setLogLines(["Starting..."]);
		try {
			if (Object.keys(enabledDefs).length === 0) {
				throw new Error("Enable at least one building before optimizing.");
			}
			const job = await createOptimizationJob({
				width,
				height,
				defs: enabledDefs,
			});
			setLogLines([`Job ${job.jobId.slice(0, 8)} queued...`]);
			const state = await waitForOptimizationResult(job.jobId);
			if (state.status === "failed" || !state.result) {
				throw new Error(state.error || "Optimization failed");
			}
			setGrid(state.result.grid);
			setLogLines(state.result.log);
			setStats(state.result.stats);
			setCounts(state.result.counts);
			setElapsed(performance.now() - startedAt);
		} catch (e) {
			setError(e instanceof Error ? e.message : "Unknown optimization error");
			setLogLines([]);
			setGrid(null);
			setStats(null);
			setCounts([]);
			setElapsed(null);
		} finally {
			setRunning(false);
			setRunStartedAt(null);
		}
	};

	const handleClearResults = () => {
		setGrid(null);
		setStats(null);
		setCounts([]);
		setLogLines([]);
		setElapsed(null);
		setError(null);
		setRunStartedAt(null);
	};

	const handleEditorJsonChange = (value: string) => {
		setEditorJson(value);
		if (!selectedType) return;
		try {
			const nextDef = parseBuildingDraft(value);
			setDefs((current) => ({ ...current, [selectedType]: nextDef }));
			setEditorError(null);
		} catch (e) {
			setEditorError(e instanceof Error ? e.message : "Invalid JSON");
		}
	};

	const applyAppearanceField = (field: "color" | "mark", value: string) => {
		if (!selectedType) return;
		const currentDef = defs[selectedType];
		if (!currentDef) return;
		const nextDef = cloneBuildingDef(currentDef);
		const nextAppearance = { ...(nextDef.appearance ?? {}) };
		if (value.trim()) {
			nextAppearance[field] = value;
		} else {
			delete nextAppearance[field];
		}
		nextDef.appearance =
			Object.keys(nextAppearance).length > 0 ? nextAppearance : undefined;
		setDefs((current) => ({ ...current, [selectedType]: nextDef }));
		setEditorJson(formatBuildingDraft(nextDef));
		setEditorError(null);
	};

	const handleRenameCommit = () => {
		if (!selectedType) return;
		const trimmed = editorTypeDraft.trim().replace(/\s+/g, "_");
		if (!trimmed) {
			setEditorError("Building key cannot be empty.");
			return;
		}
		if (trimmed === selectedType) {
			setEditorTypeDraft(selectedType);
			return;
		}
		if (Object.hasOwn(defs, trimmed)) {
			setEditorError(`A building named "${trimmed}" already exists.`);
			return;
		}
		setDefs((current) => {
			const nextEntries = Object.entries(current).map(([key, value]) =>
				key === selectedType ? [trimmed, value] : [key, value],
			);
			return Object.fromEntries(nextEntries);
		});
		setDisabledTypes((current) =>
			current.map((type) => (type === selectedType ? trimmed : type)).sort(),
		);
		setSelectedType(trimmed);
		setEditorError(null);
	};

	const handleResetDraft = () => {
		if (!selectedType || !Object.hasOwn(defs, selectedType)) return;
		setEditorTypeDraft(selectedType);
		setEditorJson(formatBuildingDraft(defs[selectedType]));
		setEditorError(null);
	};

	const handleAddBuilding = () => {
		const nextType = createUniqueBuildingKey(defs);
		const nextDef = createEmptyBuildingDef();
		setDefs((current) => ({ ...current, [nextType]: nextDef }));
		setDisabledTypes((current) => current.filter((type) => type !== nextType));
		setSelectedType(nextType);
		setError(null);
	};

	const cellSize = grid
		? Math.max(
				6,
				Math.min(
					26,
					Math.floor(Math.min(560 / grid[0].length, 500 / grid.length)),
				),
			)
		: 20;

	const usableTiles = stats?.tiles ?? 0;
	const selectedDef = selectedType ? defs[selectedType] : null;
	const selectedAppearance = selectedType
		? resolveBuildingAppearance(defs, selectedType)
		: null;

	const toggleDisabledType = (type: string) => {
		setDisabledTypes((current) =>
			current.includes(type)
				? current.filter((item) => item !== type)
				: [...current, type].sort(),
		);
	};

	const gridVars = grid
		? assignInlineVars({
				[styles.cellAreaWidthVar]: `${grid[0].length * cellSize}px`,
				[styles.cellAreaHeightVar]: `${grid.length * cellSize}px`,
			})
		: undefined;

	return (
		<div className={`${themeClass} ${styles.app}`}>
			<div className={styles.header}>
				<h1 className={styles.title}>URBEK LAYOUT OPTIMIZER</h1>
				<div className={styles.subtitle}>
					Go-backed optimization · Config-driven building editor
				</div>
			</div>

			<div className={styles.controls}>
				<Lab text="W">
					<NI value={width} onChange={setWidth} min={1} max={48} />
				</Lab>
				<Lab text="H">
					<NI value={height} onChange={setHeight} min={1} max={48} />
				</Lab>
				<Btn onClick={() => void handleRun()} disabled={running} bg="#2563eb">
					{running ? "⏳ …" : "▶ Optimize"}
				</Btn>
				<Btn onClick={handleClearResults} bg="#374151">
					Clear
				</Btn>
				{elapsed != null && (
					<span className={styles.elapsed}>
						{elapsed < 1000
							? `${elapsed.toFixed(0)}ms`
							: `${(elapsed / 1000).toFixed(1)}s`}
					</span>
				)}
			</div>

			{error && <div className={styles.errorText}>Error: {error}</div>}

			<div className={styles.content}>
				<div className={styles.gridColumn}>
					{grid ? (
						<div className={styles.gridBoard} style={gridVars}>
							{grid.flatMap((row, r) =>
								row.map((cell, c) => {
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
										<div
											key={`${r}-${c}`}
											onMouseEnter={() =>
												setHovered(
													cell
														? { r, c, type: cell.type, anchor: cell.anchor }
														: { r, c, type: null },
												)
											}
											onMouseLeave={() => setHovered(null)}
											className={styles.gridCell}
											style={cellVars}
										>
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
									);
								}),
							)}
						</div>
					) : (
						<div className={styles.emptyState}>Press ▶ Optimize</div>
					)}
					{hovered && (
						<div className={styles.hoveredInfo}>
							({hovered.r},{hovered.c}){" "}
							{hovered.type ? (
								<span
									className={styles.hoveredType}
									style={assignInlineVars({
										[styles.dynamicColorVar]: colorMap[hovered.type],
									})}
								>
									{hovered.type.replace(/_/g, " ")} [{markMap[hovered.type]}]
								</span>
							) : (
								"empty"
							)}
						</div>
					)}
				</div>

				<div className={styles.sidebar}>
					<Panel title="Buildings">
						<div className={styles.actionsRow}>
							<Btn onClick={handleAddBuilding} bg="#1f6f4a">
								+ Add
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
											onChange={() => toggleDisabledType(type)}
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

					{stats && (
						<Panel title="Production">
							<Row l="Active" v={stats.active} clr="#22c55e" />
							{stats.residents > 0 && (
								<Row l="Residents" v={stats.residents} clr="#60a5fa" />
							)}
							{stats.happiness > 0 && (
								<Row l="Happiness" v={stats.happiness} clr="#fbbf24" />
							)}
							<div className={styles.resourceSection}>
								<div className={styles.resourceHeader}>
									Resource · Total (per tile)
								</div>
								{getAllRes(stats).map(({ key, net }) => (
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

					{grid && (
						<Panel title="Counts">
							{counts.map(({ type, count, active }) => (
								<div key={type} className={styles.legendRow}>
									<span
										className={styles.countsType}
										style={assignInlineVars({
											[styles.dynamicColorVar]: colorMap[type],
										})}
									>
										{type.replace(/_/g, " ")} [{markMap[type]}]
									</span>
									<span>
										<span className={styles.countsActive}>{active}</span>
										<span className={styles.countsTotal}>/{count}</span>
									</span>
								</div>
							))}
						</Panel>
					)}

					{logLines.length > 0 && (
						<Panel title="Log">
							<div ref={logRef} className={styles.log}>
								{logLines.map((line, i) => (
									<div
										key={i}
										className={styles.logLine}
										style={assignInlineVars({
											[styles.dynamicColorVar]: line.includes("✓")
												? vars.colors.success
												: line.includes("->")
													? vars.colors.textStrong
													: vars.colors.textDim,
										})}
									>
										{line}
									</div>
								))}
							</div>
						</Panel>
					)}
				</div>

				<div className={styles.editorColumn}>
					<Panel title="Selected Building">
						{selectedType && selectedDef && selectedAppearance ? (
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
											{selectedType.replace(/_/g, " ")}
										</div>
										<div className={styles.editorHint}>
											Blank style fields use deterministic fallbacks.
										</div>
									</div>
								</div>

								<label className={styles.fieldLabel}>
									Key
									<input
										value={editorTypeDraft}
										onChange={(e) => setEditorTypeDraft(e.target.value)}
										onBlur={handleRenameCommit}
										onKeyDown={(event) => {
											if (event.key === "Enter") {
												event.preventDefault();
												handleRenameCommit();
											}
										}}
										className={styles.textInput}
									/>
								</label>

								<div className={styles.editorFieldGrid}>
									<label className={styles.fieldLabel}>
										Color
										<input
											value={selectedDef.appearance?.color ?? ""}
											onChange={(e) =>
												applyAppearanceField("color", e.target.value)
											}
											placeholder="#27ae60 or hsl(...)"
											className={styles.textInput}
										/>
									</label>
									<label className={styles.fieldLabel}>
										Mark
										<input
											value={selectedDef.appearance?.mark ?? ""}
											onChange={(e) =>
												applyAppearanceField("mark", e.target.value)
											}
											placeholder="emoji or short label"
											className={styles.textInput}
											maxLength={8}
										/>
									</label>
								</div>

								<div className={styles.editorActions}>
									<Btn onClick={handleResetDraft} bg="#4b5563">
										Reset draft
									</Btn>
								</div>

								<label className={styles.fieldLabel}>
									JSON
									<textarea
										value={editorJson}
										onChange={(e) => handleEditorJsonChange(e.target.value)}
										className={styles.textarea}
										placeholder="Edit the selected building JSON"
									/>
								</label>

								{editorError && (
									<div className={styles.errorText}>Editor: {editorError}</div>
								)}
							</>
						) : (
							<div className={styles.emptyEditor}>
								Select or add a building to edit its configuration.
							</div>
						)}
					</Panel>
				</div>
			</div>
		</div>
	);
}
