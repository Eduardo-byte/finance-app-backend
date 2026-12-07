import { AiService } from '../../src/ai/services/ai.service';
import { assert, YELLOW, RESET } from './utils';

export async function run() {
  console.log(`${YELLOW}Testing AiService...${RESET}`);
  const aiService = new AiService({} as any, {} as any, {} as any);
  assert(aiService !== undefined, 'AiService is initialized successfully');
}

if (require.main === module) {
  run().catch(console.error);
}
