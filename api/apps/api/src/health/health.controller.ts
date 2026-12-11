import { Controller, Get } from '@nestjs/common';
import type { HealthResponse } from '@cosmmus/shared';
import { Public } from '../common/auth/public.decorator';

@Controller('health')
export class HealthController {
  @Public()
  @Get()
  check(): HealthResponse {
    return {
      status: 'ok',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    };
  }
}
