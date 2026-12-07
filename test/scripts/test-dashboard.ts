import { DashboardService } from '../../src/services/dashboard/dashboard.service';
import { assert, YELLOW, RESET } from './utils';

export async function run() {
  console.log(`${YELLOW}Testing DashboardService...${RESET}`);
  const mockSupabaseServiceForDashboard = {
    getClient: () => {
      const queryBuilder: any = {
        from: () => queryBuilder,
        select: () => queryBuilder,
        eq: () => queryBuilder,
        gte: () => queryBuilder,
        order: () => queryBuilder,
        limit: () => queryBuilder,
      };
      // Allow it to be awaited as a Promise
      queryBuilder.then = (onfulfilled: any) =>
        onfulfilled({ data: [], error: null });
      return queryBuilder;
    },
  };
  const mockAiService = {
    generateDashboardInsights: async () => '["Mock Insight 1"]',
  };
  const dashboardService = new DashboardService(
    mockSupabaseServiceForDashboard as any,
    mockAiService as any,
  );

  const stats = await dashboardService.getDashboardStats(true); // skipAi = true
  assert(
    stats.totalBalance === 0,
    'DashboardService fetches aggregated dashboard status data',
  );
}

if (require.main === module) {
  run().catch(console.error);
}
