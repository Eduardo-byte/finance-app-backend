import { AiChatService } from '../../src/ai/services/ai-chat.service';
import { AiService } from '../../src/ai/services/ai.service';
import { assert, YELLOW, RESET } from './utils';

export async function run() {
  console.log(`${YELLOW}Testing AiChatService...${RESET}`);
  const aiService = new AiService({} as any, {} as any, {} as any);
  const mockAiChatRepo = {
    getHistory: async () => [{ role: 'user', content: 'hello' }],
    saveMessage: async () => ({ id: 'msg-1' }),
  };
  const aiChatService = new AiChatService(aiService, mockAiChatRepo as any);
  assert(
    aiChatService !== undefined,
    'AiChatService is initialized successfully',
  );
}

if (require.main === module) {
  run().catch(console.error);
}
