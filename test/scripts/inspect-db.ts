import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_KEY || '';

const supabase = createClient(supabaseUrl, supabaseKey);

async function inspect() {
  console.log('--- Fetching Accounts ---');
  const { data: accounts, error: accError } = await supabase
    .from('accounts')
    .select('*');
  if (accError) console.error(accError);
  else console.log(accounts);

  console.log('\n--- Fetching Budgets ---');
  const { data: budgets, error: budError } = await supabase
    .from('budgets')
    .select('*');
  if (budError) console.error(budError);
  else console.log(budgets);

  console.log('\n--- Fetching Recurring Transactions ---');
  const { data: recurring, error: recError } = await supabase
    .from('recurring_transactions')
    .select('*');
  if (recError) console.error(recError);
  else console.log(recurring);
}

inspect();
