import { AIChatAgent } from "@cloudflare/ai-chat";
import { callable } from "agents";
import { isValidProjectId, projectFolderUrl, STARTER_SOURCE_PREFIX } from "../../../../src/projects";

interface Env {
  SCAFFOLD_REACT_PROJECT_WORKFLOW: {
    create(options: {
      id: string;
      params: { projectId: string; sourcePrefix: string };
    }): Promise<{ id: string }>;
  };
}

export class ChatAgent extends AIChatAgent<Env> {
  env: any;
  @callable({ description: "Scaffold a new project from the R2 starter prefix into R2" })
  async scaffoldProject(input: { projectId: string }) {
    // validate: arguments from the browser are untrusted
    if (!isValidProjectId(input.projectId)) throw new Error("Invalid projectId");

    const instance = await this.env.SCAFFOLD_REACT_PROJECT_WORKFLOW.create({
      id: `scaffold-${input.projectId}`,
      params: { projectId: input.projectId, sourcePrefix: STARTER_SOURCE_PREFIX },
    });
    return { instanceId: instance.id, url: projectFolderUrl(input.projectId) };
  }
}
