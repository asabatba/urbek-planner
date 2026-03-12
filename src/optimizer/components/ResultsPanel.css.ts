import { createVar, style, styleVariants } from "@vanilla-extract/css";
import { vars } from "../theme.css";

export const dynamicColorVar = createVar();

export const selectInput = style({
	width: "100%",
	boxSizing: "border-box",
	fontFamily: vars.fonts.mono,
	fontSize: vars.fontSizes.md,
	padding: "8px 10px",
	background: vars.colors.surfaceAlt,
	color: vars.colors.text,
	border: `1px solid ${vars.colors.border}`,
	borderRadius: vars.radii.md,
	outline: "none",
});

export const inlineLabel = style({
	display: "flex",
	flexDirection: "column",
	gap: vars.space.xs,
	fontSize: vars.fontSizes.xs,
	color: vars.colors.textMuted,
	flex: 1,
});

export const statusRow = style({
	display: "flex",
	justifyContent: "space-between",
	gap: vars.space.md,
	fontSize: vars.fontSizes.sm,
});

export const statusLabel = style({
	color: vars.colors.textMuted,
});

export const statusValue = style({
	color: vars.colors.textStrong,
	fontWeight: 700,
});

export const resourceSection = style({
	borderTop: `1px solid ${vars.colors.border}`,
	paddingTop: vars.space.xs,
	marginTop: vars.space.xs,
});

export const resourceHeader = style({
	fontSize: vars.fontSizes.xs,
	color: vars.colors.textMuted,
	textTransform: "uppercase",
	letterSpacing: "1px",
	marginBottom: vars.space.xxs,
});

export const statRow = style({
	display: "flex",
	justifyContent: "space-between",
	fontSize: vars.fontSizes.md,
	marginBottom: vars.space.px,
	gap: vars.space.md,
});

export const statKey = style({
	color: vars.colors.textFaint,
});

export const netValue = styleVariants({
	positive: {
		color: vars.colors.success,
		fontWeight: 700,
	},
	negative: {
		color: vars.colors.error,
		fontWeight: 700,
	},
});

export const perTile = style({
	color: vars.colors.textMuted,
	fontSize: vars.fontSizes.xs,
});

export const countsType = style({
	color: dynamicColorVar,
});

export const countsActive = style({
	color: vars.colors.success,
});

export const countsTotal = style({
	color: vars.colors.textMuted,
});

export const log = style({
	fontSize: vars.fontSizes.xs,
	maxHeight: "130px",
	overflowY: "auto",
	lineHeight: 1.5,
	color: vars.colors.textMuted,
});

export const logLine = style({
	color: dynamicColorVar,
});

export const legendRow = style({
	display: "flex",
	alignItems: "center",
	gap: vars.space.sm,
	marginBottom: vars.space.xxs,
	fontSize: vars.fontSizes.sm,
	minWidth: 0,
});

export const filterRow = style({
	display: "flex",
	gap: vars.space.md,
	marginBottom: vars.space.md,
});

export const countButton = style({
	padding: 0,
	border: 0,
	background: "transparent",
	cursor: "pointer",
	textAlign: "left",
	fontFamily: vars.fonts.mono,
});

export const resultInspector = style({
	display: "flex",
	flexDirection: "column",
	gap: vars.space.sm,
});

export const mapPreview = style({
	margin: 0,
	padding: vars.space.lg,
	borderRadius: vars.radii.md,
	background: vars.colors.surfaceAlt,
	border: `1px solid ${vars.colors.border}`,
	fontSize: vars.fontSizes.sm,
	color: vars.colors.text,
	whiteSpace: "pre-wrap",
});
