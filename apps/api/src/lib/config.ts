import { prisma } from './prisma';

export async function getPlatformConfig() {
  let config = await prisma.platformConfig.findUnique({ where: { id: 'default' } });
  if (!config) {
    config = await prisma.platformConfig.create({
      data: { id: 'default' },
    });
  }
  return config;
}
