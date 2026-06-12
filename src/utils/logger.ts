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
  (msg: string, obj?: any, ...args: any[]): void;
  (obj: object, msg?: string, ...args: any[]): void;
}

interface CustomLogger {
  info: LogFn;
  warn: LogFn;
  error: LogFn;
  debug: LogFn;
  level: string;
}

const formatLog = (fn: any, arg1: any, arg2?: any, ...args: any[]) => {
  if (typeof arg1 === 'string') {
    if (arg2 && typeof arg2 === 'object') {
      fn(arg2, arg1, ...args);
    } else {
      fn(arg1, arg2, ...args);
    }
  } else {
    fn(arg1, arg2, ...args);
  }
};

export const logger: CustomLogger = {
  get level() {
    return pinoLogger.level;
  },
  set level(val) {
    pinoLogger.level = val;
  },
  info: (arg1: any, arg2?: any, ...args: any[]) =>
    formatLog(pinoLogger.info.bind(pinoLogger), arg1, arg2, ...args),
  warn: (arg1: any, arg2?: any, ...args: any[]) =>
    formatLog(pinoLogger.warn.bind(pinoLogger), arg1, arg2, ...args),
  error: (arg1: any, arg2?: any, ...args: any[]) =>
    formatLog(pinoLogger.error.bind(pinoLogger), arg1, arg2, ...args),
  debug: (arg1: any, arg2?: any, ...args: any[]) =>
    formatLog(pinoLogger.debug.bind(pinoLogger), arg1, arg2, ...args),
};

export const log = {
  info: (msg: string, obj?: any) =>
    obj ? pinoLogger.info(obj, msg) : pinoLogger.info(msg),
  warn: (msg: string, obj?: any) =>
    obj ? pinoLogger.warn(obj, msg) : pinoLogger.warn(msg),
  warning: (msg: string, obj?: any) =>
    obj ? pinoLogger.warn(obj, msg) : pinoLogger.warn(msg),
  error: (msg: string, obj?: any) =>
    obj ? pinoLogger.error(obj, msg) : pinoLogger.error(msg),
  debug: (msg: string, obj?: any) =>
    obj ? pinoLogger.debug(obj, msg) : pinoLogger.debug(msg),
};
