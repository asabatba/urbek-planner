import { useEffect, useMemo, useRef } from "react";
import { Panel, Row } from "../components";
import { resolveBuildingAppearance } from "../config";
import { assignInlineVars } from "../inline-vars";
import { vars } from "../theme.css";
import type { BuildingDefs, OptimizerResult } from "../types";
import { formatMapText } from "../utils/editor";
import { buildCountsView, getAllRes } from "../view-model";
import * as styles from "./ResultsPanel.css";

type ResultsPanelProps = {
	displayedResult: OptimizerResult | null;
	displayedDefs: BuildingDefs | null;
	colorMap: Record<string, string>;
	markMap: Record<string, string>;
	selectedAnchor: [number, number] | null;
	onSelectAnchor: React.Dispatch<
		React.SetStateAction<[number, number] | null>
	>;
	countSort: "count" | "type";
	countScope: "placed" | "enabled";
	onCountSortChange: (v: "count" | "type") => void;
	onCountScopeChange: (v: "placed" | "enabled") => void;
};

export function ResultsPanel({
	displayedResult,
	displayedDefs,
	colorMap,
	markMap,
	selectedAnchor,
	onSelectAnchor,
	countSort,
	countScope,
	onCountSortChange,
	onCountScopeChange,
}: ResultsPanelProps) {
	const logRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		if (logRef.current) {
			logRef.current.scrollTop = logRef.current.scrollHeight;
		}
	}, [displayedResult?.log]);

	const displayedStats = displayedResult?.stats ?? null;
	const usableTiles = displayedStats?.tiles ?? 0;

	const selectedResultState = useMemo(() => {
		if (!displayedResult || !selectedAnchor) {
			return null;
		}
		return (
			displayedResult.buildingStates.find(
				(state) =>
					state.anchor[0] === selectedAnchor[0] &&
					state.anchor[1] === selectedAnchor[1],
			) ?? null
		);
	}, [displayedResult, selectedAnchor]);

	const selectedResultDef =
		selectedResultState && displayedDefs
			? (displayedDefs[selectedResultState.type] ?? null)
			: null;

	const displayedCounts = useMemo(
		() => buildCountsView(displayedResult, displayedDefs, countScope, countSort),
		[countScope, countSort, displayedDefs, displayedResult],
	);

	return (
		<>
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
								({selectedResultState.anchor[0]},{selectedResultState.anchor[1]}
								)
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
									onCountScopeChange(
										event.target.value as "placed" | "enabled",
									)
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
									onCountSortChange(event.target.value as "count" | "type")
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
										onSelectAnchor(target.anchor);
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
		</>
	);
}
