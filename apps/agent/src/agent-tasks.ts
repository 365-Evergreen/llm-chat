import type { Env } from "./types";

export interface AgentTask {
	id: string;
	title: string;
	workflow: string;
	binding: string;
	classname: string;
	created_at: string;
}

export type AgentTaskParameterType = "text" | "number" | "boolean";

export interface AgentTaskParameter {
	name: string;
	label: string;
	type: AgentTaskParameterType;
	required: boolean;
	default?: string | number | boolean;
	description?: string;
}

interface AgentTaskWorkflow {
	binding: string;
	parameters: AgentTaskParameter[];
}

export class AgentTaskError extends Error {
	constructor(message: string, public readonly status = 400) {
		super(message);
	}
}

const TASK_WORKFLOWS: Record<string, AgentTaskWorkflow> = {
	ScaffoldReactProjectWorkflow: {
		binding: "SCAFFOLD_REACT_PROJECT_WORKFLOW",
		parameters: [
			{
				name: "projectId",
				label: "Project ID",
				type: "text",
				required: true,
				description: "URL-safe name for the new project",
			},
			{
				name: "sourcePrefix",
				label: "Source R2 prefix",
				type: "text",
				required: true,
				default: "repos/react-starter",
			},
		],
	},
	ScaffoldSPFxWebPartWorkflow: {
		binding: "SCAFFOLD_SPFX_WEB_PART_WORKFLOW",
		parameters: [
			{
				name: "projectId",
				label: "Project ID",
				type: "text",
				required: true,
				description: "URL-safe name for the new SPFx web part project",
			},
			{
				name: "sourcePrefix",
				label: "Source R2 prefix",
				type: "text",
				required: true,
				description: "R2 prefix containing the SPFx starter files",
				default: "repos/spfx-web-part-starter",
			},
		],
	},
	ScaffoldSPFxExtensionWorkflow: {
		binding: "SCAFFOLD_SPFX_EXTENSION_WORKFLOW",
		parameters: [
			{
				name: "projectId",
				label: "Project ID",
				type: "text",
				required: true,
				description: "URL-safe name for the new SPFx extension project",
			},
			{
				name: "sourcePrefix",
				label: "Source R2 prefix",
				type: "text",
				required: true,
				description: "R2 prefix containing the SPFx starter files",
				default: "repos/spfx-extension-starter",
			},
		],
	},
};

export async function listAgentTasks(env: Env): Promise<AgentTask[]> {
	const { results } = await env.D1.prepare(
		"SELECT id, title, workflow, binding, classname, created_at FROM agent_tasks ORDER BY created_at DESC",
	).all<AgentTask>();
	return results;
}

export async function getAgentTask(env: Env, id: string): Promise<AgentTask> {
	const task = await env.D1.prepare(
		"SELECT id, title, workflow, binding, classname, created_at FROM agent_tasks WHERE id = ?",
	).bind(id).first<AgentTask>();
	if (!task) throw new AgentTaskError("Task not found", 404);
	return task;
}

export function getAgentTaskWorkflow(task: AgentTask): AgentTaskWorkflow {
	const workflow = TASK_WORKFLOWS[task.classname] ?? TASK_WORKFLOWS[task.workflow];
	if (!workflow) {
		throw new AgentTaskError(`No parameter form is registered for ${task.classname}`);
	}
	if (workflow.binding !== task.binding) {
		throw new AgentTaskError(
			`Task binding ${task.binding} does not match ${workflow.binding} for ${task.classname}`,
		);
	}
	return workflow;
}

export function getAgentTaskParameters(task: AgentTask): AgentTaskParameter[] {
	return getAgentTaskWorkflow(task).parameters;
}

function validateParameters(
	workflow: AgentTaskWorkflow,
	input: unknown,
): Record<string, unknown> {
	if (!input || typeof input !== "object" || Array.isArray(input)) {
		throw new AgentTaskError("Workflow params must be an object");
	}
	const values = input as Record<string, unknown>;
	const allowed = new Set(workflow.parameters.map((parameter) => parameter.name));
	for (const name of Object.keys(values)) {
		if (!allowed.has(name)) throw new AgentTaskError(`Unknown workflow parameter: ${name}`);
	}

	const params: Record<string, unknown> = {};
	for (const parameter of workflow.parameters) {
		let value = values[parameter.name];
		if (value === undefined && parameter.default !== undefined) value = parameter.default;
		if (value === undefined || value === null || value === "") {
			if (parameter.required) {
				throw new AgentTaskError(`${parameter.label} is required`);
			}
			continue;
		}
		if (parameter.type === "text") {
			if (typeof value !== "string") {
				throw new AgentTaskError(`${parameter.label} must be text`);
			}
			if (parameter.required && !value.trim()) {
				throw new AgentTaskError(`${parameter.label} is required`);
			}
		} else if (parameter.type === "number") {
			if (typeof value !== "number" || !Number.isFinite(value)) {
				throw new AgentTaskError(`${parameter.label} must be a number`);
			}
		} else if (typeof value !== "boolean") {
			throw new AgentTaskError(`${parameter.label} must be true or false`);
		}
		params[parameter.name] = value;
	}
	return params;
}

export async function runAgentTask(
	env: Env,
	task: AgentTask,
	input: unknown,
): Promise<{ instanceId: string }> {
	const workflow = getAgentTaskWorkflow(task);
	const params = validateParameters(workflow, input);
	const bindings = env as unknown as Record<string, unknown>;
	const binding = bindings[workflow.binding] as Workflow<unknown> | undefined;
	if (!binding || typeof binding.create !== "function") {
		throw new AgentTaskError(`Workflow binding is not configured: ${workflow.binding}`, 500);
	}
	const instance = await binding.create({
		id: `agent-task-${task.id}-${crypto.randomUUID()}`,
		params,
	});
	return { instanceId: instance.id };
}
