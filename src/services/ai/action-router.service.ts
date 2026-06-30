import { Injectable } from '@nestjs/common';
import { AiToolRegistry } from './tool-registry.service';
import { AgentAction } from './types';

@Injectable()
export class AiActionRouter {
  constructor(private readonly toolRegistry: AiToolRegistry) {}

  routeAction(action: AgentAction): 'fetch' | 'mutation' | 'unknown' {
    if (!this.toolRegistry.validateAction(action)) {
      return 'unknown';
    }
    if (this.toolRegistry.isFetchAction(action)) {
      return 'fetch';
    }
    return 'mutation';
  }
}
