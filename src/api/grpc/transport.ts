import type { Interceptor } from '@connectrpc/connect';
import { createGrpcWebTransport } from '@connectrpc/connect-web';
import type { TokenStore } from '../tokenStore';

/** Adds `Authorization: Bearer <access token>` when a token is held. */
export function authInterceptor(tokens: TokenStore): Interceptor {
  return (next) => (req) => {
    const token = tokens.get()?.accessToken;
    if (token) req.header.set('Authorization', `Bearer ${token}`);
    return next(req);
  };
}

export function createTransport(baseUrl: string, tokens: TokenStore) {
  return createGrpcWebTransport({ baseUrl, interceptors: [authInterceptor(tokens)] });
}
