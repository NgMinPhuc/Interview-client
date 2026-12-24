import { Code, ConnectError, type Interceptor } from '@connectrpc/connect';
import { createGrpcWebTransport } from '@connectrpc/connect-web';
import type { TokenStore } from '../tokenStore';
import { isCredentialRejection } from './errors';

const AUTH_BYPASS_METHODS = new Set(['Login', 'Register', 'Refresh', 'login', 'register', 'refresh']);

function isAuthBypassMethod(req: { service?: { typeName?: string }; method?: { name?: string } }): boolean {
  return Boolean(req.service?.typeName?.endsWith('IdentityService') && req.method?.name && AUTH_BYPASS_METHODS.has(req.method.name));
}

async function prepareRetryToken(
  tokens: TokenStore,
  sentAuth: string | null,
  originalErr: unknown,
): Promise<string | null> {
  const handlers = tokens.getAuthHandlers?.();
  if (!handlers) throw originalErr;

  const currentToken = tokens.get()?.accessToken;
  if (currentToken && sentAuth !== `Bearer ${currentToken}`) {
    return currentToken;
  }

  const outcome = await handlers.refresh();
  if (outcome === 'fatal') {
    handlers.onAuthExpired();
    throw originalErr;
  }
  if (outcome === 'transient') {
    throw new ConnectError('Unable to refresh session', Code.Unavailable);
  }
  return tokens.get()?.accessToken ?? null;
}

/**
 * Adds `Authorization: Bearer <access token>` when a token is held and not already set.
 * On UNAUTHENTICATED for authenticated calls (excluding caller-set Authorization, auth bypass
 * methods, and credential rejections like wrong password), triggers one shared refresh (or
 * reuses an already-newer token) and retries once; only a fatal refusal clears login.
 */
export function authInterceptor(tokens: TokenStore): Interceptor {
  return (next) => async (req) => {
    const callerSetAuth = req.header.has('Authorization');
    if (!callerSetAuth) {
      const token = tokens.get()?.accessToken;
      if (token) req.header.set('Authorization', `Bearer ${token}`);
    }
    const sentAuth = req.header.get('Authorization');
    const canRecover = !callerSetAuth && !isAuthBypassMethod(req);

    try {
      const res = await next(req);
      if (res.stream && canRecover) {
        const originalStream = res.message;
        const wrappedStream = (async function* () {
          let receivedAny = false;
          try {
            for await (const item of originalStream) {
              receivedAny = true;
              yield item;
            }
          } catch (streamErr) {
            if (receivedAny) throw streamErr;
            const connectErr = ConnectError.from(streamErr);
            if (connectErr.code !== Code.Unauthenticated || isCredentialRejection(connectErr)) {
              throw streamErr;
            }
            const freshToken = await prepareRetryToken(tokens, sentAuth, streamErr);
            if (freshToken) req.header.set('Authorization', `Bearer ${freshToken}`);
            try {
              const retryRes = await next(req);
              if (retryRes.stream) {
                for await (const item of retryRes.message) {
                  yield item;
                }
              }
            } catch (retryErr) {
              const retryConnect = ConnectError.from(retryErr);
              if (retryConnect.code === Code.Unauthenticated && !isCredentialRejection(retryConnect)) {
                tokens.getAuthHandlers?.()?.onAuthExpired();
              }
              throw retryErr;
            }
          }
        })();
        return { ...res, message: wrappedStream };
      }
      return res;
    } catch (err) {
      if (!canRecover) throw err;
      const connectErr = ConnectError.from(err);
      if (connectErr.code !== Code.Unauthenticated || isCredentialRejection(connectErr)) {
        throw err;
      }

      const freshToken = await prepareRetryToken(tokens, sentAuth, err);
      if (freshToken) {
        req.header.set('Authorization', `Bearer ${freshToken}`);
      }
      try {
        return await next(req);
      } catch (retryErr) {
        const retryConnect = ConnectError.from(retryErr);
        if (retryConnect.code === Code.Unauthenticated && !isCredentialRejection(retryConnect)) {
          tokens.getAuthHandlers?.()?.onAuthExpired();
        }
        throw retryErr;
      }
    }
  };
}

function isEmptyOrEmptyTrailerFrame(buf: Uint8Array): boolean {
  if (buf.byteLength === 0) return true;
  return (
    buf.byteLength === 5 &&
    buf[0] === 0x80 &&
    buf[1] === 0 &&
    buf[2] === 0 &&
    buf[3] === 0 &&
    buf[4] === 0
  );
}

function buildTrailerFrame(headers: Headers, grpcStatus: string): Uint8Array<ArrayBuffer> {
  const lines = [`grpc-status: ${grpcStatus}`];
  const grpcMessage = headers.get('grpc-message');
  if (grpcMessage !== null) lines.push(`grpc-message: ${grpcMessage}`);
  const details = headers.get('grpc-status-details-bin');
  if (details !== null) lines.push(`grpc-status-details-bin: ${details}`);
  const payload = new TextEncoder().encode(`${lines.join('\r\n')}\r\n`);
  const frame = new Uint8Array(5 + payload.byteLength);
  frame[0] = 0x80;
  const view = new DataView(frame.buffer);
  view.setUint32(1, payload.byteLength, false);
  frame.set(payload, 5);
  return frame;
}

/**
 * Traefik's grpcWeb middleware answers trailers-only errors with `grpc-status`/`grpc-message`
 * in HTTP headers plus an empty trailer frame (`80 00 00 00 00`). connect-web reads the empty
 * frame, finds no status, and maps it to INTERNAL. Rebuild the trailer frame from the headers.
 */
export function wrapGrpcWebFetch(baseFetch: typeof fetch = globalThis.fetch): typeof fetch {
  return async (input, init) => {
    const res = await baseFetch(input, init);
    const grpcStatus = res.headers.get('grpc-status');
    if (!grpcStatus || grpcStatus === '0') return res;

    const buf = new Uint8Array(await res.arrayBuffer());
    const headers = new Headers(res.headers);
    if (isEmptyOrEmptyTrailerFrame(buf)) {
      headers.delete('content-length');
      const frame = buildTrailerFrame(res.headers, grpcStatus);
      return new Response(frame, { status: res.status, statusText: res.statusText, headers });
    }
    return new Response(buf, { status: res.status, statusText: res.statusText, headers });
  };
}

export function createTransport(baseUrl: string, tokens: TokenStore) {
  return createGrpcWebTransport({
    baseUrl,
    interceptors: [authInterceptor(tokens)],
    fetch: wrapGrpcWebFetch(),
  });
}
