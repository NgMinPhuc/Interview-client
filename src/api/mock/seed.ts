import type { Card, KbCard, Session, Source, Turn, User } from '../types';

export interface MockUser extends User {
  password: string;
}

export interface MockNugget {
  text: string;
  /** Lower-case keyword; a nugget counts as covered when the answer contains it. */
  keyword: string;
}

export interface MockCard extends Card {
  nuggets: MockNugget[];
  sources: Source[];
}

const src = (chunkId: string, title: string, headingPath: string, snippet: string): Source => ({
  chunkId,
  title,
  headingPath,
  snippet,
});

export const MOCK_CARDS: MockCard[] = [
  {
    cardId: 'card_go_1',
    skillId: 'go.concurrency',
    difficulty: 2,
    question: 'How do you stop a goroutine leak when a consumer exits early?',
    nuggets: [
      { text: 'Pass a context and select on ctx.Done()', keyword: 'context' },
      { text: 'Close or drain channels so senders unblock', keyword: 'channel' },
      { text: 'Use errgroup or WaitGroup to join workers', keyword: 'waitgroup' },
    ],
    sources: [
      src('go-ctx-01', 'Go Concurrency Patterns: Context', 'Cancellation > Done channel', 'ctx.Done() is closed when the work done on behalf of ctx should be cancelled.'),
    ],
  },
  {
    cardId: 'card_go_2',
    skillId: 'go.concurrency',
    difficulty: 3,
    question: 'When would you pick a mutex over a channel in Go?',
    nuggets: [
      { text: 'Mutex guards shared state; channels transfer ownership', keyword: 'state' },
      { text: 'Avoid holding a lock across blocking calls', keyword: 'lock' },
    ],
    sources: [
      src('go-mu-02', 'Effective Go', 'Concurrency > Share by communicating', 'Do not communicate by sharing memory; share memory by communicating.'),
    ],
  },
  {
    cardId: 'card_pg_1',
    skillId: 'postgres.indexing',
    difficulty: 2,
    question: 'A query filters on (tenant_id, created_at) and sorts by created_at. Which index do you create and why?',
    nuggets: [
      { text: 'Composite B-tree with equality column first', keyword: 'composite' },
      { text: 'Column order matches filter then sort', keyword: 'order' },
      { text: 'Verify with EXPLAIN ANALYZE', keyword: 'explain' },
    ],
    sources: [
      src('pg-idx-01', 'PostgreSQL Docs: Multicolumn Indexes', 'Indexes > Multicolumn Indexes', 'A multicolumn B-tree index is most efficient when there are constraints on the leading columns.'),
    ],
  },
  {
    cardId: 'card_pg_2',
    skillId: 'postgres.indexing',
    difficulty: 3,
    question: 'Why might Postgres ignore an index and do a sequential scan?',
    nuggets: [
      { text: 'Low selectivity makes a seq scan cheaper', keyword: 'selectiv' },
      { text: 'Stale statistics; run ANALYZE', keyword: 'analyze' },
    ],
    sources: [
      src('pg-plan-02', 'PostgreSQL Docs: Planner Statistics', 'Performance Tips > Statistics', 'The planner needs up-to-date statistics to choose good plans.'),
    ],
  },
  {
    cardId: 'card_k8s_1',
    skillId: 'k8s.networking',
    difficulty: 2,
    question: 'How does a request reach a Pod through a ClusterIP Service?',
    nuggets: [
      { text: 'kube-proxy programs iptables/IPVS rules for the virtual IP', keyword: 'kube-proxy' },
      { text: 'Endpoints select Pods by label', keyword: 'label' },
      { text: 'DNS name resolves to the ClusterIP', keyword: 'dns' },
    ],
    sources: [
      src('k8s-svc-01', 'Kubernetes Docs: Service', 'Concepts > Services > Virtual IPs', 'kube-proxy is responsible for implementing a form of virtual IP for Services.'),
    ],
  },
  {
    cardId: 'card_react_1',
    skillId: 'react.hooks',
    difficulty: 2,
    question: 'Why does a useEffect with an object in its dependency array run on every render?',
    nuggets: [
      { text: 'Dependencies compare by reference (Object.is)', keyword: 'reference' },
      { text: 'Memoize with useMemo or move the object out', keyword: 'usememo' },
    ],
    sources: [
      src('react-eff-01', 'React Docs: Synchronizing with Effects', 'Effects > Dependencies', 'React compares each dependency with its previous value using Object.is.'),
    ],
  },
];

export function toKbCards(cards: MockCard[]): KbCard[] {
  return cards.map((c, i) => ({
    id: c.cardId,
    skillId: c.skillId,
    question: c.question,
    nuggets: c.nuggets.map((n) => n.text),
    status: 'ACTIVE',
    verified: i % 5 !== 4,
  }));
}

export function toCard(card: MockCard): Card {
  return { cardId: card.cardId, skillId: card.skillId, difficulty: card.difficulty, question: card.question };
}

export const ADMIN_ID = 'usr_admin';
export const DEV_ID = 'usr_dev';

export function seedUsers(createdAt: string): MockUser[] {
  return [
    { id: ADMIN_ID, email: 'admin@example.com', password: 'admin123', fullName: 'Ada Admin', role: 'ADMIN', status: 'ACTIVE', createdAt },
    { id: DEV_ID, email: 'dev@example.com', password: 'dev12345', fullName: 'Dev Candidate', role: 'CANDIDATE', status: 'ACTIVE', createdAt },
  ];
}

export interface SeededSession {
  ownerId: string;
  session: Session;
  turns: Turn[];
}

export function seedSessions(createdAt: string): SeededSession[] {
  const first = MOCK_CARDS[0]!;
  const second = MOCK_CARDS[2]!;
  return [
    {
      ownerId: DEV_ID,
      session: {
        id: 'ses_seed_1',
        mode: 'TOPIC',
        status: 'COMPLETED',
        title: 'topic: go concurrency',
        maxTurns: 2,
        turnsAsked: 2,
        stateVersion: 5,
        createdAt,
      },
      turns: [
        { turnNo: 1, card: toCard(first), answer: 'Pass a context and select on ctx.Done() in every worker.', feedback: 'Covered: context. Missing: channel draining, waitgroup join.', status: 'DONE', sources: first.sources },
        { turnNo: 2, card: toCard(second), answer: 'Mutex for shared state, channel to hand off work.', feedback: 'Covered: state. Missing: lock scope.', status: 'DONE', sources: second.sources },
      ],
    },
    {
      ownerId: DEV_ID,
      session: {
        id: 'ses_seed_2',
        mode: 'JD',
        status: 'READY',
        title: 'jd: backend engineer (postgres)',
        maxTurns: 3,
        turnsAsked: 0,
        stateVersion: 1,
        createdAt,
      },
      turns: [],
    },
  ];
}
