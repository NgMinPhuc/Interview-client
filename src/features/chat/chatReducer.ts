import type { Card, NextAction, Report, Session, SessionDetail, Turn, TurnEvent } from '../../api/types';

export interface ChatTurn extends Turn {
  next?: {
    action: NextAction;
    reason: string;
  };
}

export type ChatPhase = 'idle' | 'loading' | 'submitting' | 'streaming';

export interface ChatState {
  session: Session | null;
  turns: ChatTurn[];
  currentCard: Card | null;
  stateVersion: number;
  phase: ChatPhase;
  streamingTurnNo: number | null;
  streamingFeedback: string;
  report: Report | null;
  error: string | null;
}

export const INITIAL_CHAT_STATE: ChatState = {
  session: null,
  turns: [],
  currentCard: null,
  stateVersion: 0,
  phase: 'idle',
  streamingTurnNo: null,
  streamingFeedback: '',
  report: null,
  error: null,
};

export type ChatAction =
  | { type: 'RESET' }
  | { type: 'LOAD_START' }
  | { type: 'LOAD_SUCCESS'; detail: SessionDetail; report?: Report | null }
  | { type: 'SESSION_STARTED'; session: Session; firstCard: Card }
  | { type: 'SUBMIT_START' }
  | { type: 'STREAM_START'; turnNo: number; answer: string }
  | { type: 'FEEDBACK_DELTA'; text: string }
  | { type: 'TURN_NEXT'; event: Extract<TurnEvent, { type: 'next' }> }
  | { type: 'HYDRATE_SOURCES'; detail: SessionDetail }
  | { type: 'SESSION_ENDED'; session: Session }
  | { type: 'REPORT_LOADED'; report: Report }
  | { type: 'ERROR'; message: string };

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case 'RESET':
      return INITIAL_CHAT_STATE;

    case 'LOAD_START':
      return {
        ...state,
        phase: 'loading',
        streamingTurnNo: null,
        streamingFeedback: '',
        error: null,
      };

    case 'LOAD_SUCCESS': {
      const { detail, report = null } = action;
      return {
        session: detail.session,
        turns: detail.turns.filter((t) => t.status !== 'ASKED'),
        currentCard: detail.currentCard ?? null,
        stateVersion: detail.session.stateVersion,
        phase: 'idle',
        streamingTurnNo: null,
        streamingFeedback: '',
        report,
        error: null,
      };
    }

    case 'SESSION_STARTED':
      return {
        session: action.session,
        turns: [],
        currentCard: action.firstCard,
        stateVersion: action.session.stateVersion,
        phase: 'idle',
        streamingTurnNo: null,
        streamingFeedback: '',
        report: null,
        error: null,
      };

    case 'SUBMIT_START':
      return {
        ...state,
        phase: 'submitting',
        error: null,
      };

    case 'STREAM_START': {
      const existing = state.turns.some((t) => t.turnNo === action.turnNo);
      const nextTurns: ChatTurn[] =
        existing || !state.currentCard
          ? state.turns
          : [
              ...state.turns,
              {
                turnNo: action.turnNo,
                card: state.currentCard,
                answer: action.answer,
                feedback: '',
                status: 'EVALUATING',
                sources: [],
              },
            ];
      return {
        ...state,
        turns: nextTurns,
        currentCard: null,
        phase: 'streaming',
        streamingTurnNo: action.turnNo,
        streamingFeedback: '',
        stateVersion: state.stateVersion + 1,
        error: null,
      };
    }

    case 'FEEDBACK_DELTA':
      return {
        ...state,
        streamingFeedback: state.streamingFeedback + action.text,
      };

    case 'TURN_NEXT': {
      const { event } = action;
      const completedTurns: ChatTurn[] = state.turns.map((t) =>
        t.turnNo === state.streamingTurnNo
          ? {
              ...t,
              status: 'DONE',
              feedback: state.streamingFeedback,
              score: event.score ?? t.score,
              sources: event.sources && event.sources.length > 0 ? event.sources : t.sources,
              next: { action: event.action, reason: event.reason },
            }
          : t,
      );

      const isStop = event.action === 'stop' || !event.card;
      const nextSession: Session | null = state.session
        ? {
            ...state.session,
            status: isStop ? 'COMPLETED' : 'IN_PROGRESS',
            turnsAsked: isStop ? state.session.turnsAsked : state.session.turnsAsked + 1,
            stateVersion: event.stateVersion,
          }
        : null;

      return {
        ...state,
        session: nextSession,
        turns: completedTurns,
        currentCard: isStop ? null : (event.card ?? null),
        stateVersion: event.stateVersion,
        phase: 'idle',
        streamingTurnNo: null,
        streamingFeedback: '',
      };
    }

    case 'HYDRATE_SOURCES': {
      if (!state.session || state.session.id !== action.detail.session.id) {
        return state;
      }
      const byTurnNo = new Map(action.detail.turns.map((t) => [t.turnNo, t]));
      const mergedTurns: ChatTurn[] = state.turns.map((t) => {
        const remote = byTurnNo.get(t.turnNo);
        if (!remote) return t;
        return {
          ...remote,
          score: remote.score ?? t.score,
          sources: remote.sources.length > 0 ? remote.sources : t.sources,
          next: t.next,
        };
      });
      return {
        ...state,
        session: action.detail.session,
        turns: mergedTurns,
        stateVersion: action.detail.session.stateVersion,
      };
    }

    case 'SESSION_ENDED':
      return {
        ...state,
        session: action.session,
        currentCard: null,
        stateVersion: action.session.stateVersion,
        phase: 'idle',
        streamingTurnNo: null,
        streamingFeedback: '',
        error: null,
      };

    case 'REPORT_LOADED':
      return {
        ...state,
        report: action.report,
      };

    case 'ERROR':
      return {
        ...state,
        phase: 'idle',
        streamingTurnNo: null,
        streamingFeedback: '',
        error: action.message,
      };

    default:
      return state;
  }
}
