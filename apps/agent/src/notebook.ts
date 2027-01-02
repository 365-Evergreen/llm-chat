export const NOTEBOOK_PREFIX = "libraries/notebook/";

export function isNotebookKey(value: string): boolean {
	const normalized = value.replace(/\\/g, "/");
	return normalized === "libraries/notebook" ||
		normalized === NOTEBOOK_PREFIX ||
		normalized.startsWith(NOTEBOOK_PREFIX);
}
