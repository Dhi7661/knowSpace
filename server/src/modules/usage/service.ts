import { prisma } from '../../lib/prisma';

export interface DailyQuestionPoint {
  day: string;
  date: string;
  count: number;
}

export interface WorkspaceStorageStat {
  workspaceId: string;
  name: string;
  storageMb: number;
  documentCount: number;
}

export interface UsageSummaryDto {
  totalQuestionsAsked: number;
  totalQuestionsDelta: string;
  documentsUploaded: number;
  pagesIndexed: number;
  storageMb: number;
  aiToolRuns: number;
  summariesCount: number;
  quizzesCount: number;
  inputTokens: number;
  outputTokens: number;
  dailyQuestions: DailyQuestionPoint[];
  byWorkspace: WorkspaceStorageStat[];
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export async function getUserUsageSummary(userId: string): Promise<UsageSummaryDto> {
  const now = new Date();
  const startOfWindow = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 6, 0, 0, 0, 0)
  );

  const [
    totalQuestionsAsked,
    docAgg,
    readyPageAgg,
    summariesCount,
    quizzesCount,
    tokenAgg,
    recentUserMessages,
    workspaces,
  ] = await Promise.all([
    prisma.message.count({
      where: {
        role: 'USER',
        chat: { workspace: { userId } },
      },
    }),
    prisma.document.aggregate({
      where: { workspace: { userId } },
      _count: { _all: true },
      _sum: { fileSize: true },
    }),
    prisma.document.aggregate({
      where: { workspace: { userId }, status: 'READY' },
      _sum: { pageCount: true },
    }),
    prisma.document.count({
      where: {
        workspace: { userId },
        summary: { not: null },
      },
    }),
    prisma.quiz.count({
      where: {
        document: { workspace: { userId } },
      },
    }),
    prisma.message.aggregate({
      where: {
        role: 'ASSISTANT',
        chat: { workspace: { userId } },
      },
      _sum: {
        inputTokens: true,
        outputTokens: true,
      },
    }),
    prisma.message.findMany({
      where: {
        role: 'USER',
        createdAt: { gte: startOfWindow },
        chat: { workspace: { userId } },
      },
      select: { createdAt: true },
    }),
    prisma.workspace.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        name: true,
        documents: {
          select: { fileSize: true },
        },
      },
    }),
  ]);

  const countByDate = new Map<string, number>();
  for (const msg of recentUserMessages) {
    const key = msg.createdAt.toISOString().slice(0, 10);
    countByDate.set(key, (countByDate.get(key) ?? 0) + 1);
  }

  const dailyQuestions: DailyQuestionPoint[] = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const d = new Date(startOfWindow.getTime() + offset * 86_400_000);
    const isoDate = d.toISOString().slice(0, 10);
    dailyQuestions.push({
      day: WEEKDAY_NAMES[d.getUTCDay()],
      date: isoDate,
      count: countByDate.get(isoDate) ?? 0,
    });
  }

  const windowTotal = dailyQuestions.reduce((sum, item) => sum + item.count, 0);
  const documentsUploaded = docAgg._count._all;
  const totalBytes = docAgg._sum.fileSize ?? 0;
  const storageMb = Number((totalBytes / (1024 * 1024)).toFixed(2));
  const pagesIndexed = readyPageAgg._sum.pageCount ?? 0;

  const byWorkspace: WorkspaceStorageStat[] = workspaces.map((ws) => {
    const bytes = ws.documents.reduce((sum, d) => sum + d.fileSize, 0);
    return {
      workspaceId: ws.id,
      name: ws.name,
      storageMb: Number((bytes / (1024 * 1024)).toFixed(2)),
      documentCount: ws.documents.length,
    };
  });

  return {
    totalQuestionsAsked,
    totalQuestionsDelta: `${windowTotal} in last 7d`,
    documentsUploaded,
    pagesIndexed,
    storageMb,
    aiToolRuns: summariesCount + quizzesCount,
    summariesCount,
    quizzesCount,
    inputTokens: tokenAgg._sum.inputTokens ?? 0,
    outputTokens: tokenAgg._sum.outputTokens ?? 0,
    dailyQuestions,
    byWorkspace,
  };
}

