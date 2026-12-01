import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { AppError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { StorageAdapter } from '../../lib/storage';
import { LoginInput, RegisterInput } from './schema';

const BCRYPT_ROUNDS = 12;

export function signAuthToken(userId: string, jwtSecret: string, jwtExpiresIn: string): string {
  return jwt.sign({ sub: userId }, jwtSecret, {
    expiresIn: jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export async function registerUser(input: RegisterInput) {
  const email = input.email.toLowerCase();
  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(409, 'CONFLICT', 'An account with this email already exists.');
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const user = await prisma.user.create({
    data: {
      name: input.name,
      email,
      passwordHash,
    },
    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,
    },
  });

  return user;
}

export async function loginUser(input: LoginInput) {
  const email = input.email.toLowerCase();
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      email: true,
      passwordHash: true,
      createdAt: true,
    },
  });

  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password.');
  }

  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password.');
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  };
}

export async function deleteUser(userId: string, storage?: StorageAdapter) {
  const docs = storage
    ? await prisma.document.findMany({
        where: { workspace: { userId } },
        select: { storageKey: true },
      })
    : [];

  await prisma.user.delete({
    where: { id: userId },
  });

  if (storage && docs.length > 0) {
    await Promise.all(docs.map((d) => storage.delete(d.storageKey).catch(() => undefined)));
  }
}

