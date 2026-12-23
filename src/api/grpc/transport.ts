import type { Interceptor } from '@connectrpc/connect';
import { createGrpcWebTransport } from '@connectrpc/connect-web';
import type { TokenStore } from '../tokenStore';

/** Adds `Authorization: Bearer <access token>` when a token is held and not already set. */
export function authInterceptor(tokens: TokenStore): Interceptor {
  return (next) => (req) => {
    if (!req.header.has('Authorization')) {
      const token = tokens.get()?.accessToken;
      if (token) req.header.set('Authorization', `Bearer ${token}`);
    }
    return next(req);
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
