export type ResearchTaskType =
  | "clarify"
  | "search"
  | "fetch"
  | "extract"
  | "verify"
  | "analyze"
  | "report";

export type ResearchTaskStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed";

export interface ResearchTask {
  readonly id: string;
  readonly type: ResearchTaskType;
  readonly description: string;
  readonly status: ResearchTaskStatus;
}

export interface ResearchPlan {
  readonly briefId: string;
  readonly tasks: readonly ResearchTask[];
}

export function createResearchTask(
  task: Omit<ResearchTask, "status"> & {
    readonly status?: ResearchTaskStatus;
  },
): ResearchTask {
  const description = task.description.trim();

  if (description.length === 0) {
    throw new Error("研究任务描述不能为空。");
  }

  return {
    ...task,
    description,
    status: task.status ?? "pending",
  };
}

export function createResearchPlan(
  briefId: string,
  tasks: readonly ResearchTask[],
): ResearchPlan {
  if (tasks.length === 0) {
    throw new Error("研究计划至少需要一个任务。");
  }

  return { briefId, tasks };
}
