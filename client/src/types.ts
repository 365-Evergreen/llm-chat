export interface ChatMessage {
	role: "system" | "user" | "assistant";
	content: string;
}

export interface ChatSession {
	id: string;
	title: string;
	created_at: string;
	updated_at: string;
}

export interface UploadedFile {
	key: string;
	name: string;
	size: number;
	contentType: string;
	uploadedAt: string;
}
