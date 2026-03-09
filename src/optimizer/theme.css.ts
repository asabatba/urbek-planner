import { createTheme, globalStyle } from "@vanilla-extract/css";

export const [themeClass, vars] = createTheme({
	fonts: {
		mono: "'JetBrains Mono', 'Fira Code', 'Source Code Pro', monospace",
	},
	colors: {
		appBg: "#0c0f16",
		surface: "#141820",
		surfaceAlt: "#0a0d14",
		border: "#1f2430",
		text: "#dadfe9",
		textStrong: "#f8f0e4",
		textMuted: "#969eae",
		textFaint: "#b4bbc8",
		textDim: "#acb4c3",
		emptyTile: "#12151e",
		placeholder: "#3a3f4b",
		success: "#22c55e",
		error: "#ef4444",
		warn: "#f59e0b",
		info: "#60a5fa",
		accent: "#2563eb",
		buttonMuted: "#374151",
		buttonNeutral: "#4b5563",
		buttonSuccess: "#1f6f4a",
		buttonDanger: "#7c2d12",
	},
	radii: {
		sm: "3px",
		md: "4px",
		lg: "6px",
	},
	space: {
		px: "1px",
		xxs: "2px",
		xs: "4px",
		sm: "5px",
		md: "6px",
		lg: "8px",
		xl: "10px",
		xxl: "12px",
		xxxl: "14px",
		page: "20px",
	},
	fontSizes: {
		xs: "8px",
		sm: "10px",
		md: "12px",
		lg: "16px",
		xl: "20px",
	},
});

globalStyle("html, body, #root", {
	margin: 0,
	minHeight: "100%",
});

globalStyle("body", {
	background: vars.colors.appBg,
	color: vars.colors.text,
	fontFamily: vars.fonts.mono,
});
