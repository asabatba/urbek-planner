import { createVar, style } from "@vanilla-extract/css";
import { vars } from "./theme.css";

export const buttonBgVar = createVar();
export const rowValueColorVar = createVar();

export const panel = style({
	background: vars.colors.surface,
	border: `1px solid ${vars.colors.border}`,
	borderRadius: vars.radii.lg,
	padding: `${vars.space.md} ${vars.space.xl}`,
	marginBottom: vars.space.lg,
});

export const panelTitle = style({
	fontSize: vars.fontSizes.xs,
	fontWeight: 700,
	textTransform: "uppercase",
	letterSpacing: "1.5px",
	color: vars.colors.textMuted,
	marginBottom: vars.space.sm,
});

export const label = style({
	display: "flex",
	flexDirection: "column",
	gap: vars.space.px,
	fontSize: vars.fontSizes.xs,
	color: vars.colors.textMuted,
});

export const numberInput = style({
	fontFamily: vars.fonts.mono,
	fontSize: vars.fontSizes.md,
	padding: "2px 5px",
	width: "46px",
	background: vars.colors.appBg,
	color: vars.colors.text,
	border: `1px solid ${vars.colors.border}`,
	borderRadius: vars.radii.sm,
	outline: "none",
});

export const button = style({
	fontFamily: vars.fonts.mono,
	fontSize: vars.fontSizes.md,
	fontWeight: 600,
	padding: "4px 12px",
	borderRadius: vars.radii.md,
	border: "none",
	cursor: "pointer",
	background: buttonBgVar,
	color: vars.colors.textStrong,
	opacity: 1,
	":disabled": {
		cursor: "not-allowed",
		background: vars.colors.buttonMuted,
		opacity: 0.5,
	},
});

export const row = style({
	display: "flex",
	justifyContent: "space-between",
	fontSize: vars.fontSizes.md,
	marginBottom: vars.space.px,
});

export const rowLabel = style({
	color: vars.colors.textFaint,
});

export const rowValue = style({
	color: rowValueColorVar,
	fontWeight: 700,
});
