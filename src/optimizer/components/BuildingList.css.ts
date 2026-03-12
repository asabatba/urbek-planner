import { createVar, style } from "@vanilla-extract/css";
import { vars } from "../theme.css";

export const dynamicColorVar = createVar();

export const actionsRow = style({
	display: "flex",
	gap: vars.space.md,
	marginBottom: vars.space.md,
	flexWrap: "wrap",
});

export const buildingList = style({
	display: "flex",
	flexDirection: "column",
	gap: vars.space.xxs,
});

export const legendRow = style({
	display: "flex",
	alignItems: "center",
	gap: vars.space.sm,
	marginBottom: vars.space.xxs,
	fontSize: vars.fontSizes.sm,
	minWidth: 0,
});

export const legendButton = style({
	width: "100%",
	padding: "6px 8px",
	border: `1px solid transparent`,
	borderRadius: vars.radii.md,
	background: "transparent",
	cursor: "pointer",
	textAlign: "left",
	color: "inherit",
});

export const legendRowSelected = style({
	background: "rgba(96, 165, 250, 0.08)",
	borderColor: vars.colors.info,
});

export const legendRowDisabled = style({
	opacity: 0.45,
});

export const checkbox = style({
	margin: 0,
	flexShrink: 0,
});

export const colorSwatch = style({
	width: "10px",
	height: "10px",
	borderRadius: "2px",
	background: dynamicColorVar,
	flexShrink: 0,
});

export const markBadge = style({
	minWidth: "24px",
	height: "18px",
	display: "inline-flex",
	alignItems: "center",
	justifyContent: "center",
	borderRadius: vars.radii.sm,
	background: vars.colors.surfaceAlt,
	color: vars.colors.textStrong,
	fontSize: vars.fontSizes.xs,
	border: `1px solid ${vars.colors.border}`,
	flexShrink: 0,
});

export const legendName = style({
	color: vars.colors.textStrong,
	fontWeight: 600,
	whiteSpace: "nowrap",
});

export const legendOff = style({
	color: vars.colors.error,
	fontSize: vars.fontSizes.xs,
	flexShrink: 0,
});

export const legendSize = style({
	color: vars.colors.textMuted,
	flexShrink: 0,
});

export const legendProduction = style({
	color: vars.colors.textMuted,
	marginLeft: "auto",
	whiteSpace: "nowrap",
	overflow: "hidden",
	textOverflow: "ellipsis",
});

export const legendRequirements = style({
	color: vars.colors.warn,
	fontSize: vars.fontSizes.xs,
	flexShrink: 0,
});

export const roadLabel = style({
	color: vars.colors.textMuted,
});
