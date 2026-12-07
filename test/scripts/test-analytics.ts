import { AnalyticsService } from '../../src/services/analytics/analytics.service';
import { assert, YELLOW, RESET } from './utils';

export async function run() {
  console.log(`${YELLOW}Testing AnalyticsService...${RESET}`);
  const mockTransactionsRepoForAnalytics = {
    getAnalyticsData: async (start: string, end: string) => [
      {
        amount: -50,
        type: 'expense',
        expense_nature: 'recurring',
        categories: { name: 'Utilities' },
      },
      { amount: 150, type: 'income', categories: { name: 'Salary' } },
    ],
  };
  const analyticsService = new AnalyticsService(
    mockTransactionsRepoForAnalytics as any,
  );

  const analytics = await analyticsService.getAnalytics('06', '2026');
  assert(
    analytics.summary.totalIncome === 150,
    'AnalyticsService.getAnalytics aggregates monthly income',
  );
  assert(
    analytics.summary.totalExpense === 50,
    'AnalyticsService.getAnalytics aggregates monthly expenses',
  );
  assert(
    analytics.byCategory.length === 1 &&
      analytics.byCategory[0].name === 'Utilities',
    'AnalyticsService categorizes items correctly',
  );
}

if (require.main === module) {
  run().catch(console.error);
}
