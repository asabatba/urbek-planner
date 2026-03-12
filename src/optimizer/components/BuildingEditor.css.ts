import { createVar, style } from "@vanilla-extract/css";
import { vars } from "../theme.css";

export const dynamicColorVar = createVar();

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

export const textInput = style({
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

export const editorHeader = style({
	display: "flex",
	alignItems: "center",
	gap: vars.space.lg,
	marginBottom: vars.space.lg,
});

export const editorPreview = style({
	width: "44px",
	height: "44px",
	borderRadius: vars.radii.md,
	background: dynamicColorVar,
	display: "flex",
	alignItems: "center",
	justifyContent: "center",
	color: "#ffffff",
	flexShrink: 0,
});

export const editorPreviewMark = style({
	fontSize: vars.fontSizes.lg,
	fontWeight: 700,
});

export const editorHeaderText = style({
	minWidth: 0,
});

export const editorTitle = style({
	fontSize: vars.fontSizes.md,
	fontWeight: 700,
	color: vars.colors.textStrong,
	marginBottom: vars.space.xxs,
});

export const editorHint = style({
	fontSize: vars.fontSizes.xs,
	color: vars.colors.textMuted,
});

export const editorFieldGrid = style({
	display: "grid",
	gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
	gap: vars.space.lg,
	"@media": {
		"screen and (max-width: 520px)": {
			gridTemplateColumns: "1fr",
		},
	},
});

export const resourceEditorGrid = style({
	display: "grid",
	gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
	gap: vars.space.lg,
	"@media": {
		"screen and (max-width: 760px)": {
			gridTemplateColumns: "1fr",
		},
	},
});

export const smallTextarea = style({
	width: "100%",
	minHeight: "96px",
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

export const resourceHeader = style({
	fontSize: vars.fontSizes.xs,
	color: vars.colors.textMuted,
	textTransform: "uppercase",
	letterSpacing: "1px",
	marginBottom: vars.space.xxs,
});

export const requirementList = style({
	display: "flex",
	flexDirection: "column",
	gap: vars.space.md,
	marginBottom: vars.space.lg,
});

export const requirementCard = style({
	border: `1px solid ${vars.colors.border}`,
	borderRadius: vars.radii.lg,
	padding: vars.space.lg,
	background: vars.colors.surfaceAlt,
});

export const editorActions = style({
	display: "flex",
	justifyContent: "flex-end",
	gap: vars.space.md,
	flexWrap: "wrap",
	marginBottom: vars.space.lg,
});

export const emptyEditor = style({
	color: vars.colors.textMuted,
	fontSize: vars.fontSizes.sm,
	padding: vars.space.xs,
});
