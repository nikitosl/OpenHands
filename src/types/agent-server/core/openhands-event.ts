import type {
  AskUserAnswerEvent,
  MessageEditEvent,
  ReactionEvent,
} from "@openhands/typescript-client";

// Import all event types
import {
  ACPElicitationRequestEvent,
  ACPElicitationResponseEvent,
  ACPPlanEvent,
  ACPToolCallEvent,
  ActionEvent,
  MessageEvent,
  ObservationEvent,
  UserRejectObservation,
  AgentErrorEvent,
  SystemPromptEvent,
  CondensationEvent,
  CondensationRequestEvent,
  CondensationSummaryEvent,
  ConversationStateUpdateEvent,
  ConversationErrorEvent,
  HookExecutionEvent,
  PauseEvent,
  ServerErrorEvent,
  StreamingDeltaEvent,
} from "./events/index";

/**
 * Union type representing all possible OpenHands events.
 * This includes all main event types that can occur in the system.
 */
export type OpenHandsEvent =
  // Core action and observation events
  | ActionEvent
  | MessageEvent
  | ReactionEvent
  | AskUserAnswerEvent
  | MessageEditEvent
  | ObservationEvent
  | UserRejectObservation
  | AgentErrorEvent
  | SystemPromptEvent
  // ACP sub-agent tool call events
  | ACPToolCallEvent
  | ACPPlanEvent
  | ACPElicitationRequestEvent
  | ACPElicitationResponseEvent
  // Hook events
  | HookExecutionEvent
  // Conversation management events
  | CondensationEvent
  | CondensationRequestEvent
  | CondensationSummaryEvent
  | ConversationStateUpdateEvent
  | ConversationErrorEvent
  // Control events
  | PauseEvent
  | ServerErrorEvent
  | StreamingDeltaEvent;
