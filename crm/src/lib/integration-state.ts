import { prisma } from "@/lib/db";

export async function readState<T extends object>(id: string, fallback: T): Promise<T> {
  const row = await prisma.integrationState.findUnique({ where: { id } });
  return { ...fallback, ...((row?.data ?? {}) as Partial<T>) };
}

export async function writeState<T extends object>(id: string, data: T) {
  const json = JSON.parse(JSON.stringify(data));
  await prisma.integrationState.upsert({ where: { id }, create: { id, data: json }, update: { data: json } });
}
