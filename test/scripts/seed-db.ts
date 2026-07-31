import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_KEY || ''; // Service role key is required for auth admin!

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_KEY inside .env');
  process.exit(1);
}

// Service role client bypasses RLS and allows administrative operations
const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

async function seed() {
  console.log('🚀 Starting Couples Database Seeding...');

  const eduardoEmail = 'primary.member@example.com';
  const monicaEmail = 'partner.member@example.com';

  let eduardoId = '';
  let monicaId = '';

  // 1. Create or fetch Eduardo
  console.log(`\n--- Setting up User: ${eduardoEmail} ---`);
  const { data: edUserList, error: edSearchError } = await supabase
    .from('profiles')
    .select('id')
    .eq('email', eduardoEmail)
    .maybeSingle();

  if (edSearchError) {
    console.error('Error searching Eduardo:', edSearchError);
  }

  if (edUserList) {
    eduardoId = edUserList.id;
    console.log(`Eduardo already exists. ID: ${eduardoId}`);
  } else {
    console.log('Creating Eduardo programmatically...');
    const { data: edNewUser, error: edCreateError } =
      await supabase.auth.admin.createUser({
        email: eduardoEmail,
        password: 'Eduardo',
        email_confirm: true,
      });

    if (edCreateError || !edNewUser.user) {
      console.error('Failed to create Eduardo:', edCreateError);
    } else {
      eduardoId = edNewUser.user.id;
      console.log(`Successfully created Eduardo! ID: ${eduardoId}`);
    }
  }

  // 2. Create or fetch Monica
  console.log(`\n--- Setting up User: ${monicaEmail} ---`);
  const { data: monUserList, error: monSearchError } = await supabase
    .from('profiles')
    .select('id')
    .eq('email', monicaEmail)
    .maybeSingle();

  if (monSearchError) {
    console.error('Error searching Monica:', monSearchError);
  }

  if (monUserList) {
    monicaId = monUserList.id;
    console.log(`Monica already exists. ID: ${monicaId}`);
  } else {
    console.log('Creating Monica programmatically...');
    const { data: monNewUser, error: monCreateError } =
      await supabase.auth.admin.createUser({
        email: monicaEmail,
        password: 'Monica',
        email_confirm: true,
      });

    if (monCreateError || !monNewUser.user) {
      console.error('Failed to create Monica:', monCreateError);
    } else {
      monicaId = monNewUser.user.id;
      console.log(`Successfully created Monica! ID: ${monicaId}`);
    }
  }

  if (!eduardoId || !monicaId) {
    console.error('Missing user IDs, cannot link partners or seed accounts.');
    process.exit(1);
  }

  // Set Profile Display Names
  await supabase
    .from('profiles')
    .update({ first_name: 'Eduardo', last_name: 'Brito' })
    .eq('id', eduardoId);
  await supabase
    .from('profiles')
    .update({ first_name: 'Monica', last_name: 'Santos' })
    .eq('id', monicaId);

  // 3. Create Canonical Household & Link them as partners
  console.log('\n--- Creating Canonical Household & memberships ---');

  // Clear any existing memberships first to prevent duplicate primary key conflicts
  await supabase
    .from('household_members')
    .delete()
    .in('user_id', [eduardoId, monicaId]);

  const { data: householdRec, error: houseError } = await supabase
    .from('households')
    .insert({})
    .select()
    .single();

  if (houseError || !householdRec) {
    console.error('Failed to create household:', houseError);
    process.exit(1);
  }

  const householdId = householdRec.id;
  console.log(`Created canonical household! ID: ${householdId}`);

  const { error: edMemberError } = await supabase
    .from('household_members')
    .insert({
      household_id: householdId,
      user_id: eduardoId,
      role: 'member',
    });
  if (edMemberError)
    console.error('Error adding Eduardo as member:', edMemberError);

  const { error: monMemberError } = await supabase
    .from('household_members')
    .insert({
      household_id: householdId,
      user_id: monicaId,
      role: 'member',
    });
  if (monMemberError)
    console.error('Error adding Monica as member:', monMemberError);

  // Create profile accepted share for backwards compatibility
  await supabase
    .from('profile_shares')
    .delete()
    .in('sharer_id', [eduardoId, monicaId]);
  await supabase.from('profile_shares').insert([
    {
      sharer_id: eduardoId,
      shared_with_user_id: monicaId,
      shared_with_email: monicaEmail,
      status: 'accepted',
    },
    {
      sharer_id: monicaId,
      shared_with_user_id: eduardoId,
      shared_with_email: eduardoEmail,
      status: 'accepted',
    },
  ]);

  console.log('Successfully connected Eduardo & Monica as Household partners!');

  // 4. Seed Couples Financial Accounts
  console.log('\n--- Seeding Personal and Joint Accounts ---');

  // Clear existing accounts for these users
  await supabase.from('accounts').delete().in('user_id', [eduardoId, monicaId]);

  // A. Eduardo's Personal Account
  const { data: edAcc, error: edAccError } = await supabase
    .from('accounts')
    .insert({
      user_id: eduardoId,
      name: 'HSBC Main',
      type: 'bank',
      balance: 1500,
      included_in_safe_to_spend: true,
    })
    .select()
    .single();
  if (edAccError) console.error('Error creating Eduardo account:', edAccError);
  else console.log(`Created Eduardo personal account: HSBC Main (£1,500)`);

  // B. Monica's Personal Account
  const { data: monAcc, error: monAccError } = await supabase
    .from('accounts')
    .insert({
      user_id: monicaId,
      name: 'Monzo Private',
      type: 'bank',
      balance: 1200,
      included_in_safe_to_spend: true,
    })
    .select()
    .single();
  if (monAccError) console.error('Error creating Monica account:', monAccError);
  else console.log(`Created Monica personal account: Monzo Private (£1,200)`);

  // C. Lloyds Joint Account (Joint, split 50/50!)
  const { data: jointAcc, error: jointAccError } = await supabase
    .from('accounts')
    .insert({
      user_id: eduardoId, // Eduardo is creator, but it is joint
      name: 'Lloyds Joint Current',
      type: 'bank',
      balance: 3000,
      is_joint: true,
      included_in_safe_to_spend: true,
    })
    .select()
    .single();

  if (jointAccError) {
    console.error('Error creating joint account:', jointAccError);
  } else {
    console.log(`Created Lloyds Joint Account (£3,000)`);
    // Note: The database AFTER INSERT trigger "sync_account_memberships" has automatically
    // provisioned 50% ownership for both Eduardo and Monica inside the "account_members" table!
  }

  // 5. Seed some categories
  console.log('\n--- Seeding Categories ---');
  await supabase
    .from('categories')
    .delete()
    .in('user_id', [eduardoId, monicaId]);

  const { data: groceriesCat } = await supabase
    .from('categories')
    .insert({
      user_id: eduardoId,
      name: 'Groceries',
      type: 'expense',
      icon: 'shopping-cart',
    })
    .select()
    .single();

  const { data: diningCat } = await supabase
    .from('categories')
    .insert({
      user_id: eduardoId,
      name: 'Dining Out',
      type: 'expense',
      icon: 'coffee',
    })
    .select()
    .single();

  console.log('Seeded core categories: Groceries & Dining Out');

  // 6. Seed budgets
  if (groceriesCat && diningCat) {
    console.log('\n--- Seeding Budgets ---');
    const nowMonth = new Date().getMonth() + 1;
    const nowYear = new Date().getFullYear();

    await supabase
      .from('budgets')
      .delete()
      .in('user_id', [eduardoId, monicaId]);
    await supabase.from('budgets').insert([
      {
        user_id: eduardoId,
        category_id: groceriesCat.id,
        amount: 400,
        month: nowMonth,
        year: nowYear,
      },
      {
        user_id: eduardoId,
        category_id: diningCat.id,
        amount: 200,
        month: nowMonth,
        year: nowYear,
      },
    ]);
    console.log(
      'Seeded monthly budgets for Groceries (£400) and Dining Out (£200)',
    );
  }

  console.log('\n🎉 Database Seeding completed successfully!');
  console.log('Credentials:');
  console.log(`- Eduardo: ${eduardoEmail} (Password: Eduardo)`);
  console.log(`- Monica: ${monicaEmail} (Password: Monica)`);
}

seed();
