import type { TaskRecord } from "../lib/api";

export function relatedTasks(
  tasks: TaskRecord[] | undefined,
  sourceEntityType: TaskRecord["sourceEntityType"],
  sourceEntityId: string
): TaskRecord[] {
  return (tasks ?? []).filter(
    (task) => task.sourceEntityType === sourceEntityType && task.sourceEntityId === sourceEntityId
  );
}

export function tasksForAnchor(
  tasks: TaskRecord[] | undefined,
  targetAnchor: string
): TaskRecord[] {
  return (tasks ?? []).filter((task) => task.targetAnchor === targetAnchor);
}

export function InlineTaskList(props: {
  tasks: TaskRecord[];
  empty?: string;
  prettyDate: (value?: string) => string;
  onComplete?: (taskId: string) => void;
}) {
  if (props.tasks.length === 0) {
    return props.empty ? <p className="meta">{props.empty}</p> : null;
  }

  return (
    <div className="inline-task-list">
      {props.tasks.map((task) => (
        <article key={task.taskId} className="task-card compact-task-card">
          <div className="task-head">
            <strong>{task.title}</strong>
            <span className={`pill status-${task.status}`}>{task.status}</span>
          </div>
          <p className="meta">{task.description ?? "No description"}</p>
          <p className="meta">Due {props.prettyDate(task.dueDate)}</p>
          <div className="row">
            {task.targetAnchor ? <a href={`#${task.targetAnchor}`}>Go to section</a> : null}
            {props.onComplete && task.status !== "completed" ? (
              <button type="button" onClick={() => props.onComplete?.(task.taskId)}>
                Mark Complete
              </button>
            ) : null}
          </div>
        </article>
      ))}
    </div>
  );
}
