import type {
  EventRecord,
  Presentation,
  Proposal,
  PresenterOnEvent,
  TaskRecord,
  User
} from "./types";

/**
 * Some tasks are done by doing something in the app, not by ticking them off. Each such task
 * names an action type, and everything particular to that type is here.
 */
export const taskActionTypes = [
  "submit_bio",
  "submit_headshot",
  "rsvp",
  "choose_mailing_lists",
  "invite_presenter",
  "publish_poster",
  "submit_video_details",
  "review_proposal"
] as const;

export type TaskActionType = (typeof taskActionTypes)[number];

/** What a completion rule may look at. Each rule needs only some of it. */
export interface TaskActionFacts {
  task?: TaskRecord;
  event?: EventRecord;
  /** The person the task is about. */
  user?: User;
  presenter?: PresenterOnEvent;
  presentation?: Presentation;
  proposal?: Proposal;
  /** Of the sessions an RSVP task covers: how many await an answer, and whether any has one. */
  rsvp?: { awaiting: number; answered: boolean };
}

export interface TaskActionDefinition {
  /** What the button says. */
  label: string;
  /** Where in the app it is done. */
  href: (task: TaskRecord) => string;
  performedBy: "assignee" | "organizer";
  /** The completion rule in words, and as code. */
  completesWhen: string;
  isComplete: (facts: TaskActionFacts) => boolean;
  /** It can also be completed and reopened by hand, like an ordinary task. */
  tickable?: boolean;
  /** The button stays on a completed task, so that the answer can be changed. */
  revisitable?: boolean;
}

export const taskActions: Record<TaskActionType, TaskActionDefinition> = {
  submit_bio: {
    label: "Add bio",
    href: () => "/profile",
    performedBy: "assignee",
    completesWhen: "a bio is saved",
    isComplete: ({ presenter }) => Boolean(presenter?.bio)
  },
  submit_headshot: {
    label: "Add headshot",
    href: (task) => `/presentations?event=${task.eventId}&tab=details`,
    performedBy: "assignee",
    completesWhen: "a headshot is saved for this event",
    isComplete: ({ presenter }) => Boolean(presenter?.photoSubmittedAt)
  },
  rsvp: {
    label: "Open RSVP",
    href: (task) => `/presentations/${task.eventId}/rsvp`,
    performedBy: "assignee",
    completesWhen: "every upcoming session is answered",
    isComplete: ({ rsvp }) => Boolean(rsvp && rsvp.awaiting === 0 && rsvp.answered),
    revisitable: true
  },
  choose_mailing_lists: {
    label: "Choose lists",
    href: () => "/settings#mailing-lists",
    performedBy: "assignee",
    completesWhen: "mailing list choices are saved",
    isComplete: ({ task, user }) =>
      Boolean(task && (user?.mailingListPreferences?.chosenAt ?? "") >= task.createdAt)
  },
  invite_presenter: {
    label: "Invite",
    // Not the task's subject, who would then count as having the task.
    href: (task) => `/events/${task.eventId}/presenters?invite=${task.generatorId?.split(":")[1]}`,
    performedBy: "organizer",
    completesWhen: "their invitation is sent, or they sign in",
    isComplete: ({ user }) => Boolean(user?.invitedAt || user?.authSubject)
  },
  publish_poster: {
    label: "Add poster",
    href: (task) => `/events/${task.eventId}/marketing`,
    performedBy: "organizer",
    completesWhen: "the event has a poster",
    isComplete: ({ event }) => Boolean(event?.posterAssetIds?.length)
  },
  submit_video_details: {
    label: "Add video details",
    href: (task) => `/presentations?event=${task.eventId}&tab=slides`,
    performedBy: "assignee",
    completesWhen: "the talk has a title and description",
    isComplete: ({ presentation }) => Boolean(presentation?.title && presentation.description),
    revisitable: true
  },
  review_proposal: {
    label: "Review proposal",
    href: (task) => `/proposals/${task.generatorId?.split(":")[1]}`,
    performedBy: "organizer",
    completesWhen: "it is ticked off, or the proposal's status is no longer New",
    isComplete: ({ proposal }) => Boolean(proposal && proposal.status !== "new"),
    tickable: true,
    revisitable: true
  }
};

/** For tasks saved before they carried an action type. */
const actionsByTemplate: Record<string, TaskActionType> = {
  "presenter-submit-bio": "submit_bio",
  "presenter-submit-photo": "submit_headshot",
  "presenter-rsvp-rehearsals": "rsvp",
  "presenter-mailing-lists": "choose_mailing_lists",
  "presenter-invite": "invite_presenter",
  "event-poster-ready": "publish_poster",
  "presenter-video-details": "submit_video_details"
};

export function actionTypeOf(task: TaskRecord): TaskActionType | undefined {
  const type = task.actionType ?? actionsByTemplate[task.templateId ?? ""];
  // Old tasks may name an action the app no longer has.
  return type && type in taskActions ? type : undefined;
}

/** A task as the API sends it, with what the app needs to offer its action. */
export function withAction(task: TaskRecord) {
  const type = actionTypeOf(task);
  if (!type) {
    return task;
  }

  const { label, href, performedBy, completesWhen, tickable, revisitable } = taskActions[type];
  return {
    ...task,
    action: {
      type,
      label,
      href: href(task),
      performedBy,
      completesWhen,
      tickable,
      revisitable
    }
  };
}
