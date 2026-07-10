import { Module } from '@nestjs/common';
import { CoreModule } from '../core/core.module';
import { ContactsController } from './contacts.controller';

@Module({
  imports: [CoreModule],
  controllers: [ContactsController],
})
export class ContactsModule {}
