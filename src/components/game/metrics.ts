// Métriques de session, exposées à window.__alilm pour le harnais de test automatisé.
export interface MetricsPlayer {
  name: string;
  parts: number;
  points: number;
  duelsWon: number;
}

export interface Metrics {
  sessionId: string;
  level: string;
  senior: boolean;
  playerCount: number;
  startedAt: number;
  endedAt: number | null;
  winnerId: number | null;
  players: MetricsPlayer[];
  rolls: number;
  questions: number;
  correct: number;
  wrong: number;
  timeOuts: number;
  cellQuestions: number;
  centerAttempts: number;
  centerWins: number;
  jokersDrawn: number;
  jokersUsed: number;
  duels: number;
  partsStolen: number;
  cardsDrawn: number;
}

const metrics: Metrics = {
  sessionId: '-',
  level: '-',
  senior: false,
  playerCount: 0,
  startedAt: 0,
  endedAt: null,
  winnerId: null,
  players: [],
  rolls: 0,
  questions: 0,
  correct: 0,
  wrong: 0,
  timeOuts: 0,
  cellQuestions: 0,
  centerAttempts: 0,
  centerWins: 0,
  jokersDrawn: 0,
  jokersUsed: 0,
  duels: 0,
  partsStolen: 0,
  cardsDrawn: 0,
};

export function resetMetrics(level: string, senior: boolean, playerCount: number): void {
  metrics.sessionId = `s-${Date.now()}`;
  metrics.level = level;
  metrics.senior = senior;
  metrics.playerCount = playerCount;
  metrics.startedAt = Date.now();
  metrics.endedAt = null;
  metrics.winnerId = null;
  metrics.players = [];
  metrics.rolls = 0;
  metrics.questions = 0;
  metrics.correct = 0;
  metrics.wrong = 0;
  metrics.timeOuts = 0;
  metrics.cellQuestions = 0;
  metrics.centerAttempts = 0;
  metrics.centerWins = 0;
  metrics.jokersDrawn = 0;
  metrics.jokersUsed = 0;
  metrics.duels = 0;
  metrics.partsStolen = 0;
}

export function finalizeMetrics(
  winnerId: number,
  players: { name: string; parts: Record<string, boolean>; points: number; duelsWon: number }[],
): void {
  metrics.endedAt = Date.now();
  metrics.winnerId = winnerId;
  metrics.players = players.map((p) => ({
    name: p.name,
    parts: Object.values(p.parts).filter(Boolean).length,
    points: p.points,
    duelsWon: p.duelsWon,
  }));
}

export function exposeMetrics(): void {
  if (typeof window !== 'undefined') {
    (window as unknown as { __alilm: Metrics }).__alilm = metrics;
  }
}

export { metrics };
