import { run as runCategories } from './test-categories';
import { run as runTransactions } from './test-transactions';
import { run as runAccounts } from './test-accounts';
import { run as runBudgets } from './test-budgets';
import { run as runUser } from './test-user';
import { run as runAuth } from './test-auth';
import { run as runExpenseNatures } from './test-expense-natures';
import { run as runAnalytics } from './test-analytics';
import { run as runDashboard } from './test-dashboard';
import { run as runAi } from './test-ai';
import { run as runAiChat } from './test-ai-chat';
import { CYAN, RESET, GREEN, RED, getStats } from './utils';

async function main() {
  console.log(
    `\n${CYAN}====================================================${RESET}`,
  );
  console.log(
    `${CYAN}   🚀 STARTING STANDALONE BACKEND SERVICE TESTS      ${RESET}`,
  );
  console.log(
    `${CYAN}====================================================${RESET}\n`,
  );

  try {
    await runCategories();
    console.log();
    await runTransactions();
    console.log();
    await runAccounts();
    console.log();
    await runBudgets();
    console.log();
    await runUser();
    console.log();
    await runAuth();
    console.log();
    await runExpenseNatures();
    console.log();
    await runAnalytics();
    console.log();
    await runDashboard();
    console.log();
    await runAi();
    console.log();
    await runAiChat();
  } catch (error) {
    console.error(`\n${RED}Fatal test runner error:${RESET}`, error);
    process.exit(1);
  }

  const { passes, failures } = getStats();

  console.log(
    `\n${CYAN}====================================================${RESET}`,
  );
  console.log(
    `${CYAN}               SERVICE TESTS SUMMARY                 ${RESET}`,
  );
  console.log(
    `${CYAN}====================================================${RESET}`,
  );
  console.log(`  Total Passes  : ${GREEN}${passes}${RESET}`);
  console.log(
    `  Total Failures: ${failures > 0 ? RED : GREEN}${failures}${RESET}`,
  );
  console.log(
    `${CYAN}====================================================${RESET}\n`,
  );

  if (failures > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
