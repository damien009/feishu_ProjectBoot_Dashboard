import { Module } from '@nestjs/common';
import { CoreModule } from '../core/core.module';
import { ConsoleController } from './console.controller';

@Module({
  imports: [CoreModule],
  controllers: [ConsoleController],
})
export class ConsoleModule {}
