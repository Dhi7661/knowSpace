import { AppError } from './errors';
import { prisma } from './prisma';

export const DEMO_WORKSPACE_NAME = 'KnowSpace Sample Library';

export function getDemoEmail(): string {
  return (process.env.DEMO_EMAIL || 'demo@knowspace.app').trim().toLowerCase();
}

export function isDemoUserEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === getDemoEmail();
}

export function assertNotDemoAccountDelete(email?: string | null): void {
  if (isDemoUserEmail(email)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'The shared public demo account cannot be deleted. Register a personal account to test account deletion.'
    );
  }
}

export function assertNotDemoSampleWorkspaceMutation(
  email: string | undefined | null,
  workspaceName: string
): void {
  if (isDemoUserEmail(email) && workspaceName === DEMO_WORKSPACE_NAME) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'The preloaded demo sample workspace cannot be renamed or deleted.'
    );
  }
}

export async function assertNotDemoSampleDocumentDelete(
  email: string | undefined | null,
  workspaceId: string
): Promise<void> {
  if (!isDemoUserEmail(email)) return;
  const ws = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { name: true },
  });
  if (ws?.name === DEMO_WORKSPACE_NAME) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Preloaded sample documents in the demo library cannot be deleted.'
    );
  }
}

