import styles from "./ParameterForm.module.css";
import type { ParameterFormProps } from "./types";

export default function ParameterForm({
  parameters,
  values,
  updateParameter,
  onSubmit,
  running,
  formLoading,
  formError,
  onCancel,
}: ParameterFormProps) {
  if (formLoading) {
    return <div className={styles.emptyState}>Loading parameters...</div>;
  }
  if (formError && parameters.length === 0) {
    return <div className={styles.error}>{formError}</div>;
  }

  return (
    <form onSubmit={onSubmit}>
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
          {parameter.description && <small>{parameter.description}</small>}
        </label>
      ))}
      {formError && <div className={styles.error}>{formError}</div>}
      <div className={styles.formActions}>
        <button
          type="submit"
          className={styles.primaryButton}
          disabled={running}
        >
          {running ? "Starting..." : "Run workflow"}
        </button>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={onCancel}
          disabled={running}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
