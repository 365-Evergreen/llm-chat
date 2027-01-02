import type { SubmitEvent } from "react";
import type { AgentTaskParameter } from "../../../types";

export type ParameterValue = string | number | boolean;

export interface ParameterFormProps {
  parameters: AgentTaskParameter[];
  values: Record<string, ParameterValue>;
  updateParameter: (name: string, value: ParameterValue) => void;
  onSubmit: (event: SubmitEvent) => void | Promise<void>;
  running: boolean;
  formLoading: boolean;
  formError: string | null;
  onCancel: () => void;
}
