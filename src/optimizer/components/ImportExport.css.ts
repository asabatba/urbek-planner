import { style } from "@vanilla-extract/css";
import { vars } from "../theme.css";

export const actionsRow = style({
	display: "flex",
	gap: vars.space.md,
	marginBottom: vars.space.md,
	flexWrap: "wrap",
});

export const fieldLabel = style({
	display: "flex",
	flexDirection: "column",
	gap: vars.space.xs,
	fontSize: vars.fontSizes.xs,
	color: vars.colors.textMuted,
	marginBottom: vars.space.lg,
});

export const textarea = style({
	width: "100%",
	minHeight: "260px",
	fontFamily: vars.fonts.mono,
	fontSize: vars.fontSizes.sm,
	background: vars.colors.surfaceAlt,
	color: vars.colors.text,
	border: `1px solid ${vars.colors.border}`,
	borderRadius: vars.radii.lg,
	padding: vars.space.lg,
	resize: "vertical",
	boxSizing: "border-box",
});

export const errorText = style({
	color: vars.colors.error,
	fontSize: vars.fontSizes.sm,
	marginBottom: vars.space.lg,
});

export const infoText = style({
	color: vars.colors.info,
	fontSize: vars.fontSizes.sm,
	marginBottom: vars.space.lg,
});
