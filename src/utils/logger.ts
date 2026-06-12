import pino from 'pino';

const logLevel = process.env.LOG_LEVEL || 'info';

const pinoLogger = pino({
  level: logLevel,
  base: {
    service: 'finance-app-backend',
  },
  transport: {
    target: 'pino-pretty',
    options: {
      colorize: true,
      translateTime: 'SYS:standard',
      ignore: 'pid,hostname,service',
      singleLine: false,
    },
  },
});

interface LogFn {
  (msg: string, obj?: unknown, ...args: unknown[]): void;
  (obj: object, msg?: string, ...args: unknown[]): void;
}

interface CustomLogger {
  info: LogFn;
  warn: LogFn;
  error: LogFn;
  debug: LogFn;
  level: string;
}

const formatLog = (
  fn: (msgOrObj: any, ...args: any[]) => void,
  arg1: unknown,
  arg2?: unknown,
  ...args: unknown[]
) => {
  if (typeof arg1 === 'string') {
    if (arg2 && typeof arg2 === 'object') {
      fn(arg2, arg1, ...args);
    } else {
      fn(arg1, arg2, ...args);
    }
  } else if (arg1 && typeof arg1 === 'object') {
    fn(arg1, typeof arg2 === 'string' ? arg2 : undefined, ...args);
  } else {
    fn(String(arg1), arg2, ...args);
  }
};

export const logger: CustomLogger = {
  get level() {
    return pinoLogger.level;
  },
  set level(val) {
    pinoLogger.level = val;
  },
  info: (arg1: unknown, arg2?: unknown, ...args: unknown[]) =>
    formatLog(
      (obj, msg, ...a: unknown[]) => pinoLogger.info(obj, msg, ...a),
      arg1,
      arg2,
      ...args,
    ),
  warn: (arg1: unknown, arg2?: unknown, ...args: unknown[]) =>
    formatLog(
      (obj, msg, ...a: unknown[]) => pinoLogger.warn(obj, msg, ...a),
      arg1,
      arg2,
      ...args,
    ),
  error: (arg1: unknown, arg2?: unknown, ...args: unknown[]) =>
    formatLog(
      (obj, msg, ...a: unknown[]) => pinoLogger.error(obj, msg, ...a),
      arg1,
      arg2,
      ...args,
    ),
  debug: (arg1: unknown, arg2?: unknown, ...args: unknown[]) =>
    formatLog(
      (obj, msg, ...a: unknown[]) => pinoLogger.debug(obj, msg, ...a),
      arg1,
      arg2,
      ...args,
    ),
};

export const log = {
  info: (msg: string, obj?: unknown) =>
    obj ? pinoLogger.info(obj, msg) : pinoLogger.info(msg),
  warn: (msg: string, obj?: unknown) =>
    obj ? pinoLogger.warn(obj, msg) : pinoLogger.warn(msg),
  warning: (msg: string, obj?: unknown) =>
    obj ? pinoLogger.warn(obj, msg) : pinoLogger.warn(msg),
  error: (msg: string, obj?: unknown) =>
    obj ? pinoLogger.error(obj, msg) : pinoLogger.error(msg),
  debug: (msg: string, obj?: unknown) =>
    obj ? pinoLogger.debug(obj, msg) : pinoLogger.debug(msg),
};
