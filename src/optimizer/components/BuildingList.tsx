import { Btn, Panel } from "../components";
import { resolveBuildingAppearance } from "../config";
import { assignInlineVars } from "../inline-vars";
import type { BuildingDefs } from "../types";
import { getFootprint } from "../view-model";
import * as styles from "./BuildingList.css";

type BuildingListProps = {
	defs: BuildingDefs;
	disabledTypes: string[];
	selectedType: string | null;
	enabledDefs: BuildingDefs;
	colorMap: Record<string, string>;
	markMap: Record<string, string>;
	onSelect: (type: string) => void;
	onAdd: () => void;
	onToggle: (type: string) => void;
	onEnableAll: () => void;
	onDisableAll: () => void;
};

export function BuildingList({
	defs,
	disabledTypes,
	selectedType,
	enabledDefs,
	colorMap,
	markMap,
	onSelect,
	onAdd,
	onToggle,
	onEnableAll,
	onDisableAll,
}: BuildingListProps) {
	return (
		<Panel title="Buildings">
			<div className={styles.actionsRow}>
				<Btn onClick={onAdd} bg="#1f6f4a">
					Add
				</Btn>
				<Btn
					onClick={onEnableAll}
					bg="#1f6f4a"
					disabled={disabledTypes.length === 0}
				>
					Enable all
				</Btn>
				<Btn
					onClick={onDisableAll}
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
							onClick={() => onSelect(type)}
						>
							<input
								type="checkbox"
								checked={!disabled}
								onChange={() => onToggle(type)}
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
								<span className={styles.legendRequirements}>{nReqs}r</span>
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
	);
}
