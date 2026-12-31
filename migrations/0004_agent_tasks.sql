-- Scaffolded agent task metadata. Tracks agent tasks and their logs.
CREATE TABLE IF NOT EXISTS agent_tasks (
	id TEXT PRIMARY KEY,
	title TEXT NOT NULL,
	workflow TEXT NOT NULL,
	binding TEXT NOT NULL,
	classname TEXT NOT NULL,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_agent_tasks_created_at ON agent_tasks (created_at);

CREATE TABLE IF NOT EXISTS agent_task_logs (
	id TEXT PRIMARY KEY,
	agent_task_id TEXT NOT NULL,
	message TEXT NOT NULL,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	FOREIGN KEY (agent_task_id) REFERENCES agent_tasks (id)
);

CREATE INDEX IF NOT EXISTS idx_agent_task_logs_created_at ON agent_task_logs (created_at);