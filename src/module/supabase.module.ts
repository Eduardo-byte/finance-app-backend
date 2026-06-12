import { Module } from "@nestjs/common";
import { createSupabaseClient } from "src/db/supabase.connection";

@Module({
  providers: [
    {
      provide: 'SUPABASE_CLIENT',
      useFactory: () => createSupabaseClient(),
    },
  ],
  exports: ['SUPABASE_CLIENT'],
})
export class SupabaseModule {}