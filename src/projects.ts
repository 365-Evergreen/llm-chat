export const STARTER_SOURCE_PREFIX = "repos/react-starter";

export function isValidProjectId(value: string): boolean {
	return /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(value);
}

export function projectIdFromName(name: string): string {
	const projectId = name
		.trim()
		.toLowerCase()
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 40)
		.replace(/-+$/g, "");

	if (!isValidProjectId(projectId)) {
		throw new Error("Project name must contain at least one letter or number.");
	}
	return projectId;
}

export function projectFolderUrl(projectId: string): string {
	if (!isValidProjectId(projectId)) throw new Error(`Invalid project ID: ${projectId}`);
	return `/api/sources/browse?prefix=${encodeURIComponent(`projects/${projectId}/`)}`;
}
