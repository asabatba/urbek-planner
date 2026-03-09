import { useEffect, useMemo, useRef, useState } from "react";
import { createOptimizationJob, waitForOptimizationResult } from "./api";
import { Btn, Lab, NI, Panel, Row } from "./components";
import DEFAULT_DEFS from "./defs";
import { assignInlineVars } from "./inline-vars";
import { themeClass, vars } from "./theme.css";
import type {
	BuildingCount,
	BuildingDefs,
	Grid,
	HoveredCell,
	Stats,
} from "./types";
import * as styles from "./UrbekOptimizer.css";
import { getAllRes, getFootprint, makeColorMap } from "./view-model";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function sanitizeDefsValue(value: unknown): BuildingDefs | null {
	if (!isRecord(value)) return null;
	const sanitized: BuildingDefs = {};
	for (const [key, defValue] of Object.entries(value)) {
		if (!isRecord(defValue)) return null;
		const nextDef = { ...defValue } as BuildingDefs[string];
		if (isRecord(nextDef.constraints)) {
			const constraints = { ...nextDef.constraints };
			delete constraints.buildable_in;
			nextDef.constraints = constraints;
		}
		sanitized[key] = nextDef;
	}
	return sanitized;
}

export default function UrbekOptimizer() {
	const [width, setWidth] = useState(15);
	const [height, setHeight] = useState(15);
	const [grid, setGrid] = useState<Grid | null>(null);
	const [stats, setStats] = useState<Stats | null>(null);
	const [counts, setCounts] = useState<BuildingCount[]>([]);
	const [running, setRunning] = useState(false);
	const [logLines, setLogLines] = useState<string[]>([]);
	const [hovered, setHovered] = useState<HoveredCell | null>(null);
	const [defsText, setDefsText] = useState("");
	const [showEditor, setShowEditor] = useState(false);
	const [disabledTypes, setDisabledTypes] = useState<string[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [elapsed, setElapsed] = useState<number | null>(null);
	const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
	const logRef = useRef<HTMLDivElement | null>(null);

	const defs = useMemo<BuildingDefs>(() => {
		if (!defsText.trim()) return DEFAULT_DEFS;
		try {
			const parsed: unknown = JSON.parse(defsText);
			const raw =
				isRecord(parsed) && "buildings" in parsed ? parsed.buildings : parsed;
			const sanitized = sanitizeDefsValue(raw);
			if (!sanitized) {
				throw new Error("JSON must be an object of building definitions.");
			}
			setError(null);
			return sanitized;
		} catch (e) {
			setError(e instanceof Error ? e.message : "Unknown parse error");
			return DEFAULT_DEFS;
		}
	}, [defsText]);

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

	const colorMap = useMemo(() => makeColorMap(defs), [defs]);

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
					Go-backed optimization · Backend-derived activity and stats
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
				<Btn
					onClick={() => {
						setGrid(null);
						setStats(null);
						setCounts([]);
						setLogLines([]);
						setElapsed(null);
						setError(null);
						setRunStartedAt(null);
					}}
					bg="#374151"
				>
					Clear
				</Btn>
				<Btn onClick={() => setShowEditor(!showEditor)} bg="#4b5563">
					{showEditor ? "Hide" : "Edit"} JSON
				</Btn>
				{elapsed != null && (
					<span className={styles.elapsed}>
						{elapsed < 1000
							? `${elapsed.toFixed(0)}ms`
							: `${(elapsed / 1000).toFixed(1)}s`}
					</span>
				)}
			</div>

			{showEditor && (
				<textarea
					value={defsText}
					onChange={(e) => setDefsText(e.target.value)}
					placeholder="Paste JSON (buildable_in auto-stripped). Leave empty for defaults."
					className={styles.textarea}
				/>
			)}
			{error && <div className={styles.errorText}>Parse error: {error}</div>}

			<div className={styles.content}>
				<div className={styles.gridColumn}>
					{grid ? (
						<div className={styles.gridBoard} style={gridVars}>
							{grid.flatMap((row, r) =>
								row.map((cell, c) => {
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
										/>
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
									{hovered.type.replace(/_/g, " ")}
								</span>
							) : (
								"empty"
							)}
						</div>
					)}
				</div>

				<div className={styles.sidebar}>
					<Panel title="Legend">
						<div className={styles.actionsRow}>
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
							return (
								<div
									key={type}
									className={`${styles.legendRow} ${disabled ? styles.legendRowDisabled : ""}`}
								>
									<input
										type="checkbox"
										checked={!disabled}
										onChange={() => toggleDisabledType(type)}
										className={styles.checkbox}
									/>
									<div
										className={styles.colorSwatch}
										style={assignInlineVars({
											[styles.dynamicColorVar]: colorMap[type],
										})}
									/>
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
										<span className={styles.legendRequirements}>{nReqs}r</span>
									)}
								</div>
							);
						})}
						<div className={styles.legendRow}>
							<div
								className={styles.colorSwatch}
								style={assignInlineVars({
									[styles.dynamicColorVar]: colorMap.road,
								})}
							/>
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
										{type.replace(/_/g, " ")}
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
			</div>
		</div>
	);
}
