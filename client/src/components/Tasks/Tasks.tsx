import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import type {
  AgentTask,
  AgentTaskDetails,
  AgentTaskParameter,
  AgentTaskRunResult,
} from "../../types";
import styles from "./Tasks.module.css";

type ParameterValue = string | number | boolean;

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(body?.error ?? `HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong";
}

function formatDate(timestamp: string): string {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

export function Tasks() {
  const [tasks, setTasks] = useState<AgentTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedTask, setSelectedTask] = useState<AgentTask | null>(null);
  const [parameters, setParameters] = useState<AgentTaskParameter[]>([]);
  const [values, setValues] = useState<Record<string, ParameterValue>>({});
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setTasks(await api<AgentTask[]>("/api/tasks"));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const openRunForm = async (task: AgentTask) => {
    setSelectedTask(task);
    setParameters([]);
    setValues({});
    setFormError(null);
    setNotice(null);
    setFormLoading(true);
    try {
      const details = await api<AgentTaskDetails>(
        `/api/tasks/${encodeURIComponent(task.id)}`,
      );
      setParameters(details.parameters);
      const initial: Record<string, ParameterValue> = {};
      for (const parameter of details.parameters) {
        initial[parameter.name] =
          parameter.default ?? (parameter.type === "boolean" ? false : "");
      }
      setValues(initial);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setFormLoading(false);
    }
  };

  const closeRunForm = () => {
    if (running) return;
    setSelectedTask(null);
    setParameters([]);
    setValues({});
    setFormError(null);
  };

  const updateParameter = (name: string, value: ParameterValue) => {
    setValues((current) => ({ ...current, [name]: value }));
  };

  const runTask = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedTask || running) return;
    setRunning(true);
    setFormError(null);
    try {
      const params: Record<string, unknown> = {};
      for (const parameter of parameters) {
        const value = values[parameter.name];
        if (parameter.type === "number") {
          if (value !== "" && value !== undefined) {
            params[parameter.name] = Number(value);
          }
        } else if (parameter.type === "boolean") {
          params[parameter.name] = Boolean(value);
        } else if (value !== "" || parameter.required) {
          params[parameter.name] = value;
        }
      }
      const result = await api<AgentTaskRunResult>(
        `/api/tasks/${encodeURIComponent(selectedTask.id)}/run`,
        {
          method: "POST",
          body: JSON.stringify({ params }),
        },
      );
      setNotice(`Started ${selectedTask.title} (${result.instanceId}).`);
      setSelectedTask(null);
      setParameters([]);
      setValues({});
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className={styles.tasks}>
      <header className={styles.header}>
        <div>
          <h1>Tasks</h1>
          <p>Run agent workflows with their required parameters.</p>
        </div>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={() => void loadTasks()}
          disabled={loading}
        >
          Refresh
        </button>
      </header>

      {notice && <div className={styles.notice}>{notice}</div>}
      {error && <div className={styles.error}>{error}</div>}

      {loading ? (
        <div className={styles.emptyState}>Loading tasks...</div>
      ) : (
        <div className={styles.tableWrapper}>
          <table className={styles.taskTable} aria-label="Agent tasks">
            <thead>
              <tr>
                <th>Title</th>
                <th>Workflow</th>
                <th>Binding</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((task) => (
                <tr key={task.id}>
                  <td>{task.title}</td>
                  <td><code>{task.workflow}</code></td>
                  <td><code>{task.binding}</code></td>
                  <td>{formatDate(task.created_at)}</td>
                  <td>
                    <button
                      type="button"
                      className={styles.rowAction}
                      onClick={() => void openRunForm(task)}
                    >
                      Run
                    </button>
                  </td>
                </tr>
              ))}
              {tasks.length === 0 && (
                <tr>
                  <td colSpan={5} className={styles.emptyCell}>
                    No agent tasks found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {selectedTask && (
        <div
          className={styles.modalBackdrop}
          onClick={() => closeRunForm()}
        >
          <section
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label={`Run ${selectedTask.title}`}
            onClick={(event) => event.stopPropagation()}
          >
            <header className={styles.modalHeader}>
              <div>
                <h2>Run task</h2>
                <p>{selectedTask.title}</p>
              </div>
              <button
                type="button"
                className={styles.closeButton}
                onClick={closeRunForm}
                disabled={running}
              >
                Close
              </button>
            </header>

            {formLoading ? (
              <div className={styles.emptyState}>Loading parameters...</div>
            ) : formError && parameters.length === 0 ? (
              <div className={styles.error}>{formError}</div>
            ) : (
              <form onSubmit={(event) => void runTask(event)}>
                <p className={styles.workflowName}>{selectedTask.classname}</p>
                {parameters.map((parameter) => (
                  <label className={styles.field} key={parameter.name}>
                    <span>
                      {parameter.label}
                      {parameter.required ? " *" : ""}
                    </span>
                    {parameter.type === "boolean" ? (
                      <input
                        type="checkbox"
                        checked={Boolean(values[parameter.name])}
                        onChange={(event) =>
                          updateParameter(parameter.name, event.target.checked)
                        }
                      />
                    ) : (
                      <input
                        type={parameter.type === "number" ? "number" : "text"}
                        value={String(values[parameter.name] ?? "")}
                        required={parameter.required}
                        onChange={(event) =>
                          updateParameter(parameter.name, event.target.value)
                        }
                      />
                    )}
                    {parameter.description && (
                      <small>{parameter.description}</small>
                    )}
                  </label>
                ))}
                {formError && <div className={styles.error}>{formError}</div>}
                <div className={styles.formActions}>
                  <button
                    type="submit"
                    className={styles.primaryButton}
                    disabled={running || parameters.length === 0}
                  >
                    {running ? "Starting..." : "Run workflow"}
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={closeRunForm}
                    disabled={running}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default Tasks;
