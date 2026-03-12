import { createVar, style } from "@vanilla-extract/css";
import { vars } from "../theme.css";

export const cellAreaWidthVar = createVar();
export const cellAreaHeightVar = createVar();
export const cellLeftVar = createVar();
export const cellTopVar = createVar();
export const cellWidthVar = createVar();
export const cellHeightVar = createVar();
export const cellRadiusVar = createVar();
export const cellColorVar = createVar();
export const dynamicColorVar = createVar();

export const gridColumn = style({
	minWidth: 0,
});

export const gridBoard = style({
	position: "relative",
	width: cellAreaWidthVar,
	height: cellAreaHeightVar,
	background: vars.colors.surfaceAlt,
	borderRadius: vars.radii.lg,
	overflow: "hidden",
	border: `1px solid ${vars.colors.border}`,
	boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.02)",
});

export const gridCell = style({
	position: "absolute",
	left: cellLeftVar,
	top: cellTopVar,
	width: cellWidthVar,
	height: cellHeightVar,
	background: cellColorVar,
	borderRadius: cellRadiusVar,
	display: "flex",
	alignItems: "center",
	justifyContent: "center",
	color: "#ffffff",
	textShadow: "0 1px 1px rgba(0, 0, 0, 0.45)",
	overflow: "hidden",
});

export const gridCellButton = style({
	position: "absolute",
	left: cellLeftVar,
	top: cellTopVar,
	width: cellWidthVar,
	height: cellHeightVar,
	padding: 0,
	border: 0,
	background: "transparent",
	cursor: "pointer",
});

export const gridCellMark = style({
	fontWeight: 700,
	lineHeight: 1,
	pointerEvents: "none",
	userSelect: "none",
});

export const emptyState = style({
	width: "360px",
	height: "240px",
	display: "flex",
	alignItems: "center",
	justifyContent: "center",
	background: vars.colors.surfaceAlt,
	borderRadius: vars.radii.lg,
	border: `1px solid ${vars.colors.border}`,
	color: vars.colors.placeholder,
	fontSize: vars.fontSizes.lg,
});

export const hoveredInfo = style({
	marginTop: vars.space.xs,
	fontSize: vars.fontSizes.sm,
	color: vars.colors.textFaint,
	padding: "2px 6px",
	background: vars.colors.surface,
	borderRadius: vars.radii.sm,
	display: "inline-block",
});

export const hoveredType = style({
	color: dynamicColorVar,
	fontWeight: 700,
});
