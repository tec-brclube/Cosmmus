import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@cosmmus/db';

/**
 * O client do Prisma como provider do Nest. Diferente do ERP, não há
 * `tenantScoped`: este serviço tem um único dono (a Cosmmus).
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
