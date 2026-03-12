import { style } from "@vanilla-extract/css";
import { vars } from "./theme.css";

export const app = style({
	minHeight: "100vh",
	padding: vars.space.page,
	background: vars.colors.appBg,
	color: vars.colors.text,
	fontFamily: vars.fonts.mono,
});

export const header = style({
	marginBottom: vars.space.xxxl,
});

export const title = style({
	fontSize: vars.fontSizes.xl,
	fontWeight: 800,
	margin: 0,
	color: vars.colors.textStrong,
	letterSpacing: "2px",
});

export const subtitle = style({
	fontSize: vars.fontSizes.sm,
	color: vars.colors.textMuted,
	marginTop: vars.space.xxs,
});

export const controls = style({
	display: "flex",
	gap: vars.space.lg,
	flexWrap: "wrap",
	alignItems: "flex-end",
	marginBottom: vars.space.xxl,
	padding: "8px 12px",
	borderRadius: vars.radii.lg,
	background: vars.colors.surface,
	border: `1px solid ${vars.colors.border}`,
});

export const elapsed = style({
	fontSize: vars.fontSizes.sm,
	color: vars.colors.textMuted,
});

export const pendingBadge = style({
	fontSize: vars.fontSizes.xs,
	color: vars.colors.warn,
	padding: "3px 6px",
	borderRadius: vars.radii.sm,
	border: `1px solid ${vars.colors.warn}`,
	background: "rgba(245, 158, 11, 0.08)",
});

export const statusCard = style({
	display: "grid",
	gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
	gap: vars.space.lg,
	padding: "8px 12px",
	marginBottom: vars.space.xxl,
	borderRadius: vars.radii.lg,
	background: vars.colors.surface,
	border: `1px solid ${vars.colors.border}`,
	"@media": {
		"screen and (max-width: 760px)": {
			gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
		},
	},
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

export const errorText = style({
	color: vars.colors.error,
	fontSize: vars.fontSizes.sm,
	marginBottom: vars.space.lg,
});

export const content = style({
	display: "grid",
	gap: vars.space.xxxl,
	gridTemplateColumns:
		"minmax(360px, auto) minmax(280px, 360px) minmax(320px, 1fr)",
	alignItems: "start",
	"@media": {
		"screen and (max-width: 1180px)": {
			gridTemplateColumns: "minmax(360px, auto) minmax(320px, 1fr)",
		},
		"screen and (max-width: 860px)": {
			gridTemplateColumns: "1fr",
		},
	},
});

export const sidebar = style({
	minWidth: 0,
});

export const editorColumn = style({
	minWidth: 0,
});
