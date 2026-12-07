export interface LivenessHealthDto {
  status: 'ok';
  database: 'connected' | 'cached' | 'degraded';
  dbChecked: boolean;
  timestamp: string;
}

export interface DatabaseHealthDto {
  status: 'ok';
  database: 'connected';
  timestamp: string;
}

export interface UnreachableHealthErrorDto {
  status: 'error';
  database: 'unreachable';
  timestamp: string;
}
