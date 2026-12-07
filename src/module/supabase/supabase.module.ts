import { Module } from '@nestjs/common';
import { createSupabaseClient } from 'src/db/supabase.connection';
import { SupabaseService } from 'src/db/supabase.service';

@Module({
  providers: [
    {
      provide: 'SUPABASE_CLIENT',
      useFactory: () => createSupabaseClient(),
    },
    SupabaseService,
  ],
  exports: ['SUPABASE_CLIENT', SupabaseService],
})
export class SupabaseModule {}
