import type { CSSProperties } from "react";

function toInlineVarName(variable: string): string {
	const match = /^var\((--.+)\)$/.exec(variable);
	return match ? match[1] : variable;
}

export function assignInlineVars(
	variables: Record<string, string | number | undefined>,
): CSSProperties {
	const style: Record<string, string | number> = {};
	for (const [variable, value] of Object.entries(variables)) {
		if (value === undefined) continue;
		style[toInlineVarName(variable)] = value;
	}
	return style as CSSProperties;
}
