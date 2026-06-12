# Prompt: Build Power BI REST API Microservice in NestJS (Multi-Tenant & Pino Logged)

You are an expert NestJS and Microsoft Cloud API architect. Your mission is to implement a robust, MSAL-free, lightweight **Power BI Query Microservice** inside the codebase at `/Users/eduardobrito/Desktop/web2/web2-power-bi-microservice`.

> ### **CRITICAL TESTING RULE**
>
> - You **MUST ALWAYS** run tests when you finish any task or milestone to verify implementation correctness before marking it done.
> - Jest tests (both unit and integration tests) **MUST ALWAYS** be created under `/Users/eduardobrito/Desktop/web2/web2-power-bi-microservice/test`. No spec/test files should be placed inside `src/`.
> - Manual and automated testing scripts (utility triggers) **MUST ALWAYS** be placed under `/Users/eduardobrito/Desktop/web2/web2-power-bi-microservice/test/scripts`.

---

## 🚨 CRITICAL SECURITY RULE: NO KEY REUSE & NAMESPACED CONFIGS

> ### **CRITICAL SECURITY REQUIREMENT**
>
> - You **MUST NOT** copy, share, or reuse public/private RSA keys or certificates from other microservices (such as `google-tracking-maps-microservice`).
> - You **must** generate a **completely fresh, unique 4096-bit RSA key pair** specifically and exclusively for this Power BI microservice, following the generation steps outlined in **Step 1.5** below.
>
> ### **MULTI-TENANT ENVS (PROJECT NAMESPACING)**
>
> This microservice will serve multiple backend projects. All environment configurations (such as dataset IDs, public keys, Azure secrets, and service principal emails) **must** be prefixed by the project name in uppercase and if is related to power bi add _POWERBI_ and if related to the jwt like the public or the private key needs to add _JWT_ (e.g., `UNIQUE_`).
>
> - Unique Security: `UNIQUE_POWERBI_DATASET_ID`, `UNIQUE_JWT_PUBLIC_KEY`, etc.
> - Other Projects: `OTHER_POWERBI_DATASET_ID`, `OTHER_JWT_PUBLIC_KEY`, etc.
>
> The code must resolve these configuration variables dynamically at runtime depending on the issuer (`iss`) claim of the verified incoming client JWT.

---

## 1. Context and Objective

This microservice is a dedicated NestJS backend whose sole responsibility is to act as a secure, multi-tenant gateway for executing DAX queries against Power BI datasets and returning cleaned JSON results.

Instead of embedding reports or visual dashboards (which would require complex MSAL-node libraries and visual embed token structures), this microservice connects directly to Microsoft's **Power BI Execute Queries REST API** using a direct Axios-driven **Resource Owner Password Credentials (ROPC)** Active Directory login flow or fallback manual tokens.

To secure this microservice, you will implement asymmetric **RSA-256 JWT Authentication**. External clients (such as `ws-management-backend` or others) will sign a short-lived token using an RSA **Private Key**, and this microservice will verify the digital signature using the corresponding RSA **Public Key(s)** stored in its environment.

Additionally, you will implement a **high-fidelity Pino request tracking & logging middleware** that records every request and response lifecycle in detail (matching our Anchor CRM backend logic).

---

## 2. Directory Structure Conventions

The project has a custom structure separating components by role instead of standard NestJS feature-modules. You **must** conform to this exact architecture:

- **`src/common/guards/`**: Put security/auth guards here (e.g., `jwt-rsa.guard.ts`)
- **`src/controllers/`**: NestJS Controllers (e.g., `powerbi.controller.ts`)
- **`src/services/`**: NestJS Services handling business logic (e.g., `powerbi.service.ts`)
- **`src/models/`**: DTOs, interfaces, and schemas (e.g., `powerbi.dto.ts` or `powerbi.interface.ts`)
- **`src/mappers/`**: Custom data-cleaning and transformation functions (e.g., `powerbi.mapper.ts`)
- **`src/db/`**: Database config (Supabase client config if required)
- **`src/utils/`**: Utility files (e.g., custom Pino wrapper `logger.ts`)
- **`src/middleware/`**: Request interceptors & trace logging middleware (e.g., `request-logger.middleware.ts`)
- **`src/app.module.ts`**: The main application module where controllers, guards, and services are registered.

---

## 3. Step-by-Step Implementation Blueprint

### Step 1: Install Dependencies

Install the required packages using `npm`:

```bash
npm install axios zod @nestjs/config jsonwebtoken pino pino-pretty uuid
npm install --save-dev @types/node @types/jsonwebtoken @types/uuid
```

_(Do not install `@azure/msal-node` unless absolutely necessary; direct HTTP/Axios is preferred for performance and zero package bloat)_

### Step 1.5: Generate Fresh, Isolated RSA Keys

Using your local terminal, run the following OpenSSL commands from within `/Users/eduardobrito/Desktop/web2/web2-power-bi-microservice` to create unique certificates for **this service only**:

```bash
# 1. Generate the private key
openssl genrsa -out private_powerbi.pem 4096

# 2. Extract the public key from the private key
openssl rsa -in private_powerbi.pem -pubout -out public_powerbi.pem
```

_Note: Ensure both `.pem` files are listed in the `.gitignore` immediately to prevent accidental commits._

### Step 2: Set Up Environmental Configurations

Ensure the NestJS `ConfigService` handles keys dynamically. Your `.env` (and `.env.example` in the root) should contain namespaced project blocks:

```ini
PORT=3001
NODE_ENV=development
LOG_LEVEL=debug

# ==========================================
# UNIQUE SECURITY CONFIGURATIONS (UNIQUE_)
# ==========================================
UNIQUE_JWT_PUBLIC_KEY=""
UNIQUE_POWERBI_DATASET_ID=d052e989-f160-4b3e-a8e8-e4d491316a01
UNIQUE_POWERBI_BEARER_TOKEN=your_fallback_bearer_token
UNIQUE_POWERBI_USE_SERVICE_PRINCIPAL=true
UNIQUE_POWERBI_USER_EMAIL=service-account@unique-security.co.uk
UNIQUE_POWERBI_USER_PASSWORD=YourPasswordHere
UNIQUE_OUTLOOK_CLIENT_ID=your_client_id
UNIQUE_OUTLOOK_CLIENT_SECRET=your_client_secret
UNIQUE_OUTLOOK_TENANT_ID=your_tenant_id

# ==========================================
# OTHER FUTURE PROJECT CONFIGURATIONS (OTHER_)
# ==========================================
OTHER_JWT_PUBLIC_KEY=""
OTHER_POWERBI_DATASET_ID=another-powerbi-dataset-guid
OTHER_POWERBI_BEARER_TOKEN=another_manual_token
OTHER_POWERBI_USE_SERVICE_PRINCIPAL=true
OTHER_POWERBI_USER_EMAIL=another-service-account@domain.com
OTHER_POWERBI_USER_PASSWORD=AnotherPassword
OTHER_OUTLOOK_CLIENT_ID=another_client_id
OTHER_OUTLOOK_CLIENT_SECRET=another_client_secret
OTHER_OUTLOOK_TENANT_ID=another_tenant_id
```

### Step 3: Define Models and DTOs (`src/models/powerbi.dto.ts`)

Create a DTO class with Zod to validate arbitrary DAX queries:

```typescript
import { z } from 'zod';

export const ExecuteDaxQueryDto = z.object({
  daxQuery: z.string().min(1, 'daxQuery is required'),
});

export type ExecuteDaxQuery = z.infer<typeof ExecuteDaxQueryDto>;

export interface PowerBIQueryResponse {
  results: {
    tables: {
      rows: any[];
    }[];
  }[];
}
```

### Step 3.5: Implement Custom Pino Logger Utility (`src/utils/logger.ts`)

Create a Pino logging utility identical to the Anchor CRM logging setup, utilizing `pino-pretty` for colorized multi-line logs:

```typescript
import pino from 'pino';

const logLevel = process.env.LOG_LEVEL || 'info';

const pinoLogger = pino({
  level: logLevel,
  base: {
    service: 'web2-power-bi-microservice',
  },
  transport: {
    target: 'pino-pretty',
    options: {
      colorize: true,
      translateTime: 'SYS:standard',
      ignore: 'pid,hostname,service',
      singleLine: false, // Ensure multi-line blocks aren't collapsed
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
```

### Step 3.6: Implement Custom Tracing requestLogger Middleware (`src/middleware/request-logger.middleware.ts`)

Create a request tracker that intercept requests/responses, decodes tokens to append client/account names, and logs complete request/response summaries:

```typescript
import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { log } from '../utils/logger';
import * as jwt from 'jsonwebtoken';

export const requestLogger = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const requestId = uuidv4();
  const correlationId = (req.headers['x-correlation-id'] as string) || uuidv4();
  const startTime = Date.now();

  // Attach tracing to Request
  (req as any).requestId = requestId;
  (req as any).correlationId = correlationId;

  // Helper to extract JWT payload context if authenticated
  const getUserInfo = () => {
    let payload: any = (req as any).service;

    if (
      !payload &&
      req.headers.authorization &&
      req.headers.authorization.startsWith('Bearer ')
    ) {
      try {
        const token = req.headers.authorization.substring(7);
        payload = jwt.decode(token);
      } catch (err) {
        // Ignore decoding error in logger
      }
    }

    if (!payload) return 'empty';
    return `${payload.iss || 'unknown'} (${payload.projectPrefix || 'UNRESOLVED'})`;
  };

  const logRequest = () => {
    const requestBegin = `
================================================= REQUEST BEGIN =================================================
requestId    : ${requestId}
correlationId: ${correlationId}
accountId    : ${getUserInfo()}
URI          : ${req.protocol}://${req.get('host')}${req.originalUrl}
Method       : ${req.method}
Headers      : ${JSON.stringify(req.headers)}
Request body : ${JSON.stringify(req.body)}
================================================== REQUEST END ==================================================
`;
    log.info(requestBegin);
  };

  logRequest();

  // Capture Response Send
  const oldSend = res.send;
  res.send = function (data) {
    const duration = Date.now() - startTime;

    let bodyStr = typeof data === 'string' ? data : JSON.stringify(data);
    const MAX_BODY_LENGTH = 1000;
    if (bodyStr && bodyStr.length > MAX_BODY_LENGTH) {
      bodyStr =
        bodyStr.substring(0, MAX_BODY_LENGTH) +
        `... (truncated, total length: ${bodyStr.length})`;
    }

    const responseLog = `
================================================= RESPONSE BEGIN =================================================
requestId    : ${requestId}
correlationId: ${correlationId}
accountId    : ${getUserInfo()}
URI          : ${req.protocol}://${req.get('host')}${req.originalUrl}
Method       : ${req.method}
Status code  : ${res.statusCode}
Status text  : ${res.statusMessage || (res.statusCode === 200 ? 'OK' : '')}
Duration     : ${duration}ms
Headers      : ${JSON.stringify(res.getHeaders())}
Response body: ${bodyStr}
================================================== RESPONSE END ==================================================
`;
    log.info(responseLog);
    return oldSend.apply(res, arguments as any);
  };

  next();
};
```

### Step 4: Implement Brackets Sanitization Mapper (`src/mappers/powerbi.mapper.ts`)

Power BI table columns are returned inside bracket strings (e.g. `TableName[FieldName]`). Implement a mapper utility that sanitizes these keys:

```typescript
export class PowerBiMapper {
  /**
   * Cleans bracket keys like 'Quotations (All)[NetAmount]' into 'NetAmount'
   */
  static cleanBracketKeys(row: Record<string, any>): Record<string, any> {
    const cleanRow: any = {};
    for (const key in row) {
      const cleanKey = key.includes('[')
        ? key.split('[')[1].replace(']', '')
        : key;
      cleanRow[cleanKey] = row[key];
    }
    return cleanRow;
  }

  /**
   * Sanitizes multiple rows
   */
  static cleanRows(rows: any[]): any[] {
    return rows.map((row) => this.cleanBracketKeys(row));
  }
}
```

### Step 5: Implement Dynamic Authentication & Query Service (`src/services/powerbi.service.ts`)

Implement the service to load config dynamically based on a `projectPrefix` (e.g., `'UNIQUE'` or `'OTHER'`) extracted at runtime:

```typescript
import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { PowerBiMapper } from '../mappers/powerbi.mapper';
import { log } from '../utils/logger';

@Injectable()
export class PowerBIService {
  constructor(private readonly configService: ConfigService) {}

  /**
   * Helper to retrieve project-namespaced variables
   */
  private getProjectConfig(projectPrefix: string, key: string): string {
    const envKey = `${projectPrefix.toUpperCase()}_POWERBI_${key.toUpperCase()}`;
    return this.configService.get<string>(envKey) || '';
  }

  private async getPowerBIToken(projectPrefix: string): Promise<string> {
    const useServicePrincipal =
      this.getProjectConfig(projectPrefix, 'USE_SERVICE_PRINCIPAL') === 'true';
    const manualToken = this.getProjectConfig(projectPrefix, 'BEARER_TOKEN');

    if (useServicePrincipal) {
      return await this.fetchAzureAccessToken(projectPrefix);
    }
    if (!manualToken) {
      throw new HttpException(
        `POWERBI_BEARER_TOKEN is not set and Service Principal is disabled for project ${projectPrefix}`,
        HttpStatus.UNAUTHORIZED,
      );
    }
    return manualToken;
  }

  private async fetchAzureAccessToken(projectPrefix: string): Promise<string> {
    const clientId = this.getProjectConfig(projectPrefix, 'OUTLOOK_CLIENT_ID');
    const clientSecret = this.getProjectConfig(
      projectPrefix,
      'OUTLOOK_CLIENT_SECRET',
    );
    const tenantId = this.getProjectConfig(projectPrefix, 'OUTLOOK_TENANT_ID');
    const username = this.getProjectConfig(projectPrefix, 'USER_EMAIL');
    const password = this.getProjectConfig(projectPrefix, 'USER_PASSWORD');

    if (!clientId || !clientSecret || !tenantId || !username || !password) {
      throw new HttpException(
        `Missing Azure credentials for ROPC login flow in project ${projectPrefix}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }

    const url = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;
    const params = new URLSearchParams();
    params.append('client_id', clientId);
    params.append('client_secret', clientSecret);
    params.append('grant_type', 'password');
    params.append('username', username);
    params.append('password', password);
    params.append('scope', 'https://analysis.windows.net/powerbi/api/.default');

    try {
      const response = await axios.post(url, params, {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      });
      return response.data.access_token;
    } catch (error: any) {
      log.error(
        `Azure AD token fetch failed for ${projectPrefix}: ${error.response?.data?.error_description || error.message}`,
      );
      throw new HttpException(
        `Azure AD token fetch failed: ${error.message}`,
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  async executeDax(daxQuery: string, projectPrefix: string): Promise<any[]> {
    const datasetId = this.getProjectConfig(projectPrefix, 'DATASET_ID');
    if (!datasetId) {
      throw new HttpException(
        `No POWERBI_DATASET_ID configured for project ${projectPrefix}`,
        HttpStatus.BAD_REQUEST,
      );
    }

    const apiUrl = `https://api.powerbi.com/v1.0/myorg/datasets/${datasetId}/executeQueries`;
    const token = await this.getPowerBIToken(projectPrefix);
    const body = {
      queries: [{ query: daxQuery }],
      serializerSettings: { includeNulls: true },
    };

    try {
      const response = await axios.post(apiUrl, body, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });

      if (response.status !== 200) {
        throw new HttpException(
          `PowerBI API error: status ${response.status}`,
          HttpStatus.BAD_GATEWAY,
        );
      }

      const rawRows = response.data?.results?.[0]?.tables?.[0]?.rows || [];
      return PowerBiMapper.cleanRows(rawRows);
    } catch (error: any) {
      if (error.response?.data?.error?.['pbi.error']?.details) {
        const details = error.response.data.error['pbi.error'].details;
        const message = details.map((d: any) => d.detail?.value).join(' | ');
        log.error(`PowerBI DAX query compilation error: ${message}`);
        throw new HttpException(
          `PowerBI DAX Error: ${message}`,
          HttpStatus.BAD_REQUEST,
        );
      }
      throw new HttpException(
        `PowerBI execution failed: ${error.message}`,
        HttpStatus.BAD_GATEWAY,
      );
    }
  }
}
```

### Step 5.5: Implement Asymmetric RSA-256 JWT Guard (`src/common/guards/jwt-rsa.guard.ts`)

Create the custom bouncer guard. It will dynamically search environment variables for any entries containing `'PUBLIC_KEY'` (e.g. `UNIQUE_POWERBI_PUBLIC_KEY`, `OTHER_POWERBI_PUBLIC_KEY`), parse them cleanly, and use them to verify incoming asymmetric JWT digital signatures.

```typescript
import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import * as jwt from 'jsonwebtoken';
import { log } from '../../utils/logger';

export interface ServiceAuthenticatedRequest extends Request {
  service?: any;
}

@Injectable()
export class JwtRsaGuard implements CanActivate {
  private readonly publicKeys: { [projectPrefix: string]: string } = {};

  constructor() {
    // Dynamically load all environment variables containing 'PUBLIC_KEY'
    // Map them to their project prefixes (e.g., UNIQUE_POWERBI_PUBLIC_KEY -> UNIQUE)
    Object.keys(process.env)
      .filter((key) => key.includes('PUBLIC_KEY'))
      .forEach((key) => {
        const prefix = key.split('_POWERBI_')[0].toUpperCase();
        const value = process.env[key];
        if (value) {
          this.publicKeys[prefix] = value.replace(/\\n/g, '\n');
        }
      });

    if (Object.keys(this.publicKeys).length === 0) {
      log.error('No environment variables containing PUBLIC_KEY found');
      throw new Error(
        'At least one project PUBLIC_KEY for JWT verification must be defined in environment variables',
      );
    }

    log.info(
      `Security initialized: Loaded public keys for projects [ ${Object.keys(this.publicKeys).join(', ')} ]`,
    );
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<ServiceAuthenticatedRequest>();
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      log.warn(
        `Unauthorized access attempt: Missing or invalid Authorization header on ${request.url}`,
      );
      throw new UnauthorizedException(
        'Missing or invalid Authorization header',
      );
    }

    const token = authHeader.split(' ')[1];
    let decoded: any = null;
    let lastError: any = null;
    let activePrefix: string = '';

    // Verify token against all loaded public keys
    for (const [prefix, publicKey] of Object.entries(this.publicKeys)) {
      try {
        decoded = jwt.verify(token, publicKey, {
          algorithms: ['RS256'],
        });
        activePrefix = prefix;
        break;
      } catch (error) {
        lastError = error;
      }
    }

    if (decoded) {
      // Attach decoded payload and resolved projectPrefix to the request object
      request.service = {
        ...decoded,
        projectPrefix: activePrefix,
      };
      return true;
    }

    log.warn(
      `Unauthorized access attempt: Verification failed against all keys on ${request.url}`,
    );

    if (lastError && lastError.name === 'TokenExpiredError') {
      throw new UnauthorizedException('Token has expired');
    }

    throw new UnauthorizedException(
      'Invalid token signature or malformed token',
    );
  }
}
```

### Step 6: Create the Controller secured with the JWT Guard (`src/controllers/powerbi.controller.ts`)

Implement the controller endpoints, securing them with `@UseGuards(JwtRsaGuard)`, extracting the projectPrefix resolved from the guard:

```typescript
import {
  Controller,
  Post,
  Body,
  Req,
  Res,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { PowerBIService } from '../services/powerbi.service';
import {
  JwtRsaGuard,
  ServiceAuthenticatedRequest,
} from '../common/guards/jwt-rsa.guard';
import { Response } from 'express';

@Controller('powerbi')
@UseGuards(JwtRsaGuard)
export class PowerBIController {
  constructor(private readonly powerBiService: PowerBIService) {}

  @Post('query')
  async executeQuery(
    @Req() req: ServiceAuthenticatedRequest,
    @Body() body: { daxQuery: string },
    @Res() res: Response,
  ) {
    if (!body.daxQuery) {
      return res.status(HttpStatus.BAD_REQUEST).json({
        success: false,
        message: 'Missing required field: daxQuery',
      });
    }

    const projectPrefix = req.service?.projectPrefix;
    if (!projectPrefix) {
      return res.status(HttpStatus.BAD_REQUEST).json({
        success: false,
        message: 'Unable to resolve project context from signature payload',
      });
    }

    try {
      const rows = await this.powerBiService.executeDax(
        body.daxQuery,
        projectPrefix,
      );
      return res.status(HttpStatus.OK).json({
        success: true,
        project: projectPrefix,
        count: rows.length,
        data: rows,
      });
    } catch (error: any) {
      return res
        .status(
          error.getStatus
            ? error.getStatus()
            : HttpStatus.INTERNAL_SERVER_ERROR,
        )
        .json({
          success: false,
          message: error.message,
        });
    }
  }
}
```

### Step 7: Bootstrap components in `src/app.module.ts` and `src/main.ts`

1.  **Register Logger and Guards in `src/app.module.ts`**:
    Import `ConfigModule`, configure it globally, register `JwtRsaGuard` and `PowerBIService` as providers, and register `PowerBIController`.
2.  **Global Middleware Registration in `src/main.ts`**:
    Import the custom request tracking middleware and register it globally on the NestJS application instance:

    ```typescript
    import { NestFactory } from '@nestjs/core';
    import { AppModule } from './app.module';
    import { requestLogger } from './middleware/request-logger.middleware';

    async function bootstrap() {
      const app = await NestFactory.create(AppModule);

      // Register our high-fidelity Pino lifecycle request logger globally
      app.use(requestLogger);

      await app.listen(process.env.PORT || 3001);
    }
    bootstrap();
    ```

---

## 4. Verification Check

### A. Core Server Check

- Launch the microservice: `npm run start:dev`
- Ensure microservice logs print: `[web2-power-bi-microservice] INFO: Security initialized: Loaded public keys for projects [ UNIQUE, OTHER ]`

### B. Request Lifecycle Check

- Perform any API call. Verify that your terminal prints two beautifully formatted multi-line blocks for every HTTP request:
  - `================ REQUEST BEGIN ================` detailing HTTP URI, Headers, correlation IDs, and body payloads.
  - `================ RESPONSE BEGIN ================` detailing statusCode, round-trip duration, and truncated response payloads.

### C. Client JWT Signing Example (for testing with your client backend)

To call any endpoint in the secured microservice, client applications must sign their request payload with their **NEWLY generated private key** (stored inside the client .env as `POWERBI_CLIENT_PRIVATE_KEY`):

```typescript
import * as jwt from 'jsonwebtoken';

// 1. Load private key
const privateKey = process.env.POWERBI_CLIENT_PRIVATE_KEY.replace(/\\n/g, '\n');

// 2. Sign token with RS256 algorithm and 5-minute lifespan
const token = jwt.sign({ iss: 'unique-security-backend' }, privateKey, {
  algorithm: 'RS256',
  expiresIn: '5m',
});

// 3. Make HTTP request passing 'Authorization: Bearer ' + token
```

### D. Test Secure Endpoint Integration

- Making a raw request without a token (or with an invalid signature) must fail with `401 Unauthorized`.
- Making a request using a signed token must succeed:

```bash
# Obtain a signed token from your client backend test suite, and run:
curl -X POST http://localhost:3001/powerbi/query \
  -H "Authorization: Bearer <SIGNED_RSA_JWT>" \
  -H "Content-Type: application/json" \
  -d '{"daxQuery": "EVALUATE TOPN(10, '\''Quotations (All)'\'')"}'
```

- Verify the output returns standard JSON rows with a `200 OK` status and names `project: "UNIQUE"`.

</final_file_content>

IMPORTANT: For any future changes to this file, use the final_file_content shown above as your reference. This content reflects the current state of the file, including any auto-formatting (e.g., if you used single quotes but the formatter converted them to double quotes). Always base your SEARCH/REPLACE operations on this final version to ensure accuracy.
