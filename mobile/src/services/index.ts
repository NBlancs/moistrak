import { env } from '@/config/env';

import type { MoistrakApi } from './api';
import { createHttpApi } from './http/http-api';
import { createMockApi } from './mock/mock-api';

/**
 * The single API instance the app talks to: the Supabase-hosted MOISTRAK API with the local
 * server as fallback, or in-app demo data when EXPO_PUBLIC_USE_MOCK_API=true.
 */
export const api: MoistrakApi = env.useMockApi
  ? createMockApi()
  : createHttpApi({
      servers: [
        { url: env.apiUrl, kind: 'cloud' },
        { url: env.fallbackApiUrl, kind: 'local' },
      ],
      livePollMs: env.livePollMs,
      demoControls: env.demoControls,
    });

export { ApiError, errorMessage } from './api';
export type { MoistrakApi, ServerInfo } from './api';
