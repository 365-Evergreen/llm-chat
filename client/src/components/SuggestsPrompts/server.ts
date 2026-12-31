import { AIChatAgent } from "@cloudflare/ai-chat";
import { callable } from "agents";

interface Env {
  SCAFFOLD_REACT_PROJECT_WORKFLOW: {
    create(options: {
      id: string;
      params: { projectId: string; repo: string; ref: string };
    }): Promise<{ id: string }>;
  };
}

export class ChatAgent extends AIChatAgent<Env> {
  env: any;
  @callable({ description: "Scaffold a new project from a starter repo into R2" })
  async scaffoldProject(input: { projectId: string; repo: string; ref?: string }) {
    // validate: arguments from the browser are untrusted
    if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(input.projectId)) throw new Error("Invalid projectId");
    if (!/^[\w.-]+\/[\w.-]+$/.test(input.repo)) throw new Error("Invalid repo");

    const instance = await this.env.SCAFFOLD_REACT_PROJECT_WORKFLOW.create({
      id: input.projectId, // idempotent
      params: { projectId: input.projectId, repo: input.repo, ref: input.ref ?? "main" },
    });
    return { instanceId: instance.id };
  }
}
