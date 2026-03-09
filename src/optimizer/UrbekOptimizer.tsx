import { useEffect, useMemo, useRef, useState } from "react";
import { createOptimizationJob, waitForOptimizationResult } from "./api";
import { Btn, Lab, NI, Panel, Row } from "./components";
import DEFAULT_DEFS from "./defs";
import { getFp, isActive } from "./engine";
import type { BuildingDefs, Grid, HoveredCell, Stats } from "./types";
import {
	computeStats,
	getAllRes,
	getBuildingCounts,
	makeColorMap,
} from "./view-model";

const FONT = "'JetBrains Mono', 'Fira Code', 'Source Code Pro', monospace";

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
	const [running, setRunning] = useState(false);
	const [logLines, setLogLines] = useState<string[]>([]);
	const [hovered, setHovered] = useState<HoveredCell | null>(null);
	const [defsText, setDefsText] = useState("");
	const [showEditor, setShowEditor] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [elapsed, setElapsed] = useState<number | null>(null);
	const [showInactive, setShowInactive] = useState(false);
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
			const job = await createOptimizationJob({ width, height, defs });
			setLogLines([`Job ${job.jobId.slice(0, 8)} queued...`]);
			const state = await waitForOptimizationResult(job.jobId);
			if (state.status === "failed" || !state.result) {
				throw new Error(state.error || "Optimization failed");
			}
			setGrid(state.result.grid);
			setLogLines(state.result.log);
			setStats(computeStats(state.result.grid, defs));
			setElapsed(performance.now() - startedAt);
		} catch (e) {
			setError(e instanceof Error ? e.message : "Unknown optimization error");
			setLogLines([]);
			setGrid(null);
			setStats(null);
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

	const inactiveSet = useMemo<Set<number>>(() => {
		if (!grid || !showInactive) return new Set();
		const s = new Set<number>();
		const seen = new Set<number>();
		for (let r = 0; r < grid.length; r++) {
			for (let c = 0; c < grid[0].length; c++) {
				const cell = grid[r][c];
				if (!cell || cell.type === "road") continue;
				const key = cell.anchor[0] * 10000 + cell.anchor[1];
				if (seen.has(key)) continue;
				seen.add(key);
				if (!isActive(grid, defs, cell.type, cell.anchor[0], cell.anchor[1])) {
					const { w, h } = getFp(defs, cell.type);
					for (let dr = 0; dr < h; dr++) {
						for (let dc = 0; dc < w; dc++) {
							s.add((cell.anchor[0] + dr) * 10000 + cell.anchor[1] + dc);
						}
					}
				}
			}
		}
		return s;
	}, [grid, defs, showInactive]);

	const usableTiles = grid
		? (() => {
				let t = 0;
				for (const row of grid) {
					for (const c of row) if (c && c.type !== "road") t++;
				}
				return t;
			})()
		: 0;

	return (
		<div
			style={{
				fontFamily: FONT,
				background: "#0c0f16",
				color: "#c8cdd6",
				minHeight: "100vh",
				padding: 20,
			}}
		>
			<div style={{ marginBottom: 14 }}>
				<h1
					style={{
						fontSize: 18,
						fontWeight: 800,
						margin: 0,
						color: "#e8e0d4",
						letterSpacing: 2,
					}}
				>
					URBEK LAYOUT OPTIMIZER
				</h1>
				<div style={{ fontSize: 9, color: "#4b5260", marginTop: 2 }}>
					Maximizes total production · Activation-aware marginal scoring ·
					Multi-phase
				</div>
			</div>

			<div
				style={{
					display: "flex",
					gap: 8,
					flexWrap: "wrap",
					alignItems: "flex-end",
					marginBottom: 12,
					padding: "8px 12px",
					borderRadius: 6,
					background: "#141820",
					border: "1px solid #1f2430",
				}}
			>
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
				{grid && (
					<Btn
						onClick={() => setShowInactive(!showInactive)}
						bg={showInactive ? "#b45309" : "#4b5563"}
					>
						{showInactive ? "Hide" : "Show"} inactive
					</Btn>
				)}
				{elapsed != null && (
					<span style={{ fontSize: 9, color: "#4b5260" }}>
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
					style={{
						width: "100%",
						height: 140,
						fontFamily: FONT,
						fontSize: 9,
						background: "#141820",
						color: "#c8cdd6",
						border: "1px solid #1f2430",
						borderRadius: 6,
						padding: 8,
						resize: "vertical",
						boxSizing: "border-box",
						marginBottom: 12,
					}}
				/>
			)}
			{error && (
				<div style={{ color: "#ef4444", fontSize: 9, marginBottom: 8 }}>
					Parse error: {error}
				</div>
			)}

			<div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
				<div style={{ flexShrink: 0 }}>
					{grid ? (
						<div
							style={{
								position: "relative",
								width: grid[0].length * cellSize,
								height: grid.length * cellSize,
								background: "#0a0d14",
								borderRadius: 6,
								overflow: "hidden",
								border: "1px solid #1f2430",
							}}
						>
							{grid.flatMap((row, r) =>
								row.map((cell, c) => {
									const inactive =
										showInactive && inactiveSet.has(r * 10000 + c);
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
											style={{
												position: "absolute",
												left: c * cellSize,
												top: r * cellSize,
												width: cellSize - (cellSize > 10 ? 1 : 0),
												height: cellSize - (cellSize > 10 ? 1 : 0),
												background: cell
													? colorMap[cell.type] || "#e74c3c"
													: "#12151e",
												opacity: inactive ? 0.2 : 1,
												borderRadius: cellSize > 14 ? 2 : 0,
											}}
										/>
									);
								}),
							)}
						</div>
					) : (
						<div
							style={{
								width: 360,
								height: 240,
								display: "flex",
								alignItems: "center",
								justifyContent: "center",
								background: "#0a0d14",
								borderRadius: 6,
								border: "1px solid #1f2430",
								color: "#3a3f4b",
								fontSize: 11,
							}}
						>
							Press ▶ Optimize
						</div>
					)}
					{hovered && (
						<div
							style={{
								marginTop: 4,
								fontSize: 9,
								color: "#555b68",
								padding: "2px 6px",
								background: "#141820",
								borderRadius: 3,
							}}
						>
							({hovered.r},{hovered.c}){" "}
							{hovered.type ? (
								<span
									style={{ color: colorMap[hovered.type], fontWeight: 700 }}
								>
									{hovered.type.replace(/_/g, " ")}
									{hovered.type !== "road" &&
										grid &&
										(isActive(
											grid,
											defs,
											hovered.type,
											hovered.anchor[0],
											hovered.anchor[1],
										)
											? " ✓"
											: " ✗")}
								</span>
							) : (
								"empty"
							)}
						</div>
					)}
				</div>

				<div style={{ flex: 1, minWidth: 200, maxWidth: 320 }}>
					<Panel title="Legend">
						{Object.keys(defs).map((t) => {
							const def = defs[t];
							const { w, h } = getFp(defs, t);
							const prod = def.production
								? Object.entries(def.production)
										.map(([k, v]) => `+${v} ${k}`)
										.join(", ")
								: "—";
							const nReqs = (def.requirements || []).filter(
								(r) => r.type === "count",
							).length;
							return (
								<div
									key={t}
									style={{
										display: "flex",
										alignItems: "center",
										gap: 5,
										marginBottom: 2,
										fontSize: 9,
									}}
								>
									<div
										style={{
											width: 10,
											height: 10,
											borderRadius: 2,
											background: colorMap[t],
											flexShrink: 0,
										}}
									/>
									<span style={{ color: "#e8e0d4", fontWeight: 600 }}>
										{t.replace(/_/g, " ")}
									</span>
									{w > 1 && (
										<span style={{ color: "#4b5260" }}>
											{w}×{h}
										</span>
									)}
									<span
										style={{
											color: "#4b5260",
											marginLeft: "auto",
											whiteSpace: "nowrap",
										}}
									>
										{prod}
									</span>
									{nReqs > 0 && (
										<span style={{ color: "#f59e0b", fontSize: 8 }}>
											{nReqs}r
										</span>
									)}
								</div>
							);
						})}
						<div
							style={{
								display: "flex",
								alignItems: "center",
								gap: 5,
								marginTop: 2,
								fontSize: 9,
							}}
						>
							<div
								style={{
									width: 10,
									height: 10,
									borderRadius: 2,
									background: colorMap.road,
									flexShrink: 0,
								}}
							/>
							<span style={{ color: "#4b5260" }}>road</span>
						</div>
					</Panel>

					{stats && (
						<Panel title="Production">
							<Row l="Active" v={stats.active} clr="#22c55e" />
							<Row
								l="Inactive"
								v={stats.inactive}
								clr={stats.inactive > 0 ? "#ef4444" : "#4b5260"}
							/>
							{stats.residents > 0 && (
								<Row l="Residents" v={stats.residents} clr="#60a5fa" />
							)}
							{stats.happiness > 0 && (
								<Row l="Happiness" v={stats.happiness} clr="#fbbf24" />
							)}
							<div
								style={{
									borderTop: "1px solid #1f2430",
									paddingTop: 4,
									marginTop: 4,
								}}
							>
								<div
									style={{
										fontSize: 8,
										color: "#4b5260",
										textTransform: "uppercase",
										letterSpacing: 1,
										marginBottom: 2,
									}}
								>
									Resource · Total (per tile)
								</div>
								{getAllRes(stats).map(({ key, net }) => (
									<div
										key={key}
										style={{
											display: "flex",
											justifyContent: "space-between",
											fontSize: 10,
											marginBottom: 1,
										}}
									>
										<span style={{ color: "#9ca3af" }}>{key}</span>
										<span>
											<span
												style={{
													color: net >= 0 ? "#22c55e" : "#ef4444",
													fontWeight: 700,
												}}
											>
												{net}
											</span>
											<span style={{ color: "#4b5260", fontSize: 8 }}>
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
							{getBuildingCounts(grid, defs).map(({ type, count, active }) => (
								<div
									key={type}
									style={{
										display: "flex",
										justifyContent: "space-between",
										fontSize: 9,
										marginBottom: 1,
									}}
								>
									<span style={{ color: colorMap[type] }}>
										{type.replace(/_/g, " ")}
									</span>
									<span>
										<span style={{ color: "#22c55e" }}>{active}</span>
										<span style={{ color: "#4b5260" }}>/{count}</span>
									</span>
								</div>
							))}
						</Panel>
					)}

					{logLines.length > 0 && (
						<Panel title="Log">
							<div
								ref={logRef}
								style={{
									fontSize: 8,
									maxHeight: 130,
									overflowY: "auto",
									lineHeight: 1.5,
									color: "#4b5260",
								}}
							>
								{logLines.map((l, i) => (
									<div
										key={i}
										style={{
											color: l.includes("✓")
												? "#22c55e"
												: l.includes("->")
													? "#e8e0d4"
													: "#6b7280",
										}}
									>
										{l}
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
