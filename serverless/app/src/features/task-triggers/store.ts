import type { TaskTrigger, TriggerAudience } from "../domain/task-triggers";
import type { TaskRecord } from "../domain/types";

/** A trigger firing for one event or rehearsal. */
export interface TriggerFiring {
  triggerId: string;
  occasionKey: string;
  /** As it was when first fired. A changed audience adds nothing for this occasion. */
  audience: TriggerAudience["kind"];
  /**
   * Who an "after" trigger fired for, settled then. A task that is not one per person has the
   * single slot "". Other group triggers look afresh each run, for people who have joined.
   */
  slots: string[];
  firedAt: string;
  /** All its tasks have been made, and no more are to come. */
  done?: boolean;
}

export interface TaskTriggerStore {
  listTaskTriggers(): Promise<TaskTrigger[]>;
  findTaskTrigger(triggerId: string): Promise<TaskTrigger | undefined>;
  saveTaskTrigger(trigger: TaskTrigger): Promise<void>;
  deleteTaskTrigger(triggerId: string): Promise<void>;
  findTriggerFiring(triggerId: string, occasionKey: string): Promise<TriggerFiring | undefined>;
  /** Records a firing, unless it already is one; says whether it did. */
  startTriggerFiring(firing: TriggerFiring): Promise<boolean>;
  finishTriggerFiring(firing: TriggerFiring): Promise<void>;
  /** The slots that have ever had a task made. */
  listTriggeredSlots(triggerId: string, occasionKey: string): Promise<string[]>;
  /**
   * Saves a task, unless one was ever made for this firing and slot; says whether it did. Safe
   * against runs that overlap.
   */
  createTriggeredTask(task: TaskRecord, occasionKey: string, slot: string): Promise<boolean>;
}
