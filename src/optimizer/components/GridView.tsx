import { assignInlineVars } from "../inline-vars";
import { vars } from "../theme.css";
import type { Grid } from "../types";
import * as styles from "./GridView.css";

type GridViewProps = {
	grid: Grid | null;
	colorMap: Record<string, string>;
	markMap: Record<string, string>;
	selectedAnchor: [number, number] | null;
	onSelectAnchor: (anchor: [number, number]) => void;
};

export function GridView({
	grid,
	colorMap,
	markMap,
	selectedAnchor,
	onSelectAnchor,
}: GridViewProps) {
	const cellSize = grid
		? Math.max(
				6,
				Math.min(
					26,
					Math.floor(Math.min(560 / grid[0].length, 500 / grid.length)),
				),
			)
		: 20;

	const gridVars = grid
		? assignInlineVars({
				[styles.cellAreaWidthVar]: `${grid[0].length * cellSize}px`,
				[styles.cellAreaHeightVar]: `${grid.length * cellSize}px`,
			})
		: undefined;

	return (
		<div className={styles.gridColumn}>
			{grid ? (
				<div className={styles.gridBoard} style={gridVars}>
					{grid.flatMap((row, r) =>
						row.map((cell, c) => {
							const selected =
								selectedAnchor != null &&
								cell != null &&
								cell.anchor[0] === selectedAnchor[0] &&
								cell.anchor[1] === selectedAnchor[1];
							const muted =
								selectedAnchor != null &&
								(!cell ||
									cell.anchor[0] !== selectedAnchor[0] ||
									cell.anchor[1] !== selectedAnchor[1]);
							const isAnchor =
								cell != null && cell.anchor[0] === r && cell.anchor[1] === c;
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
											onSelectAnchor(cell.anchor);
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
	);
}
