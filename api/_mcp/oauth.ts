// Sign-in for an app's MCP server, the shared way: Supabase Auth's OAuth 2.1
// server is the authorization server, and the app is only the protected
// resource. Clients (claude.ai, ChatGPT, Claude Code) find Supabase from the
// app's protected-resource metadata (RFC 9728), register and sign the person
// in there, and send back a Supabase access token for that person. The app
// reads with the anon key plus that token, so RLS still scopes every row and
// no service-role key or extra secret is needed. Pure: no I/O.
//
// Supabase setup per project (docs/mcp-kit.md): Authentication > OAuth Server
// on, Authorization Path `/oauth/consent`, dynamic registration on.

export interface ProtectedResourceOptions {
  /** The MCP URL a person pastes, e.g. https://app.example/api/mcp. */
  resource: string;
  /** The Supabase project URL, e.g. https://abc.supabase.co. */
  supabaseUrl: string;
  /** Shown by some clients. */
  resourceName?: string;
  scopes?: string[];
}

/** Supabase's OAuth 2.1 issuer for a project URL. */
export function supabaseIssuer(supabaseUrl: string): string {
  return `${supabaseUrl.replace(/\/+$/, '')}/auth/v1`;
}

/** The RFC 9728 document served at /.well-known/oauth-protected-resource[/path]. */
export function protectedResourceMetadata(options: ProtectedResourceOptions) {
  return {
    resource: options.resource,
    authorization_servers: [supabaseIssuer(options.supabaseUrl)],
    bearer_methods_supported: ['header'],
    ...(options.scopes?.length ? { scopes_supported: options.scopes } : {}),
    ...(options.resourceName ? { resource_name: options.resourceName } : {}),
  };
}

/** Where a resource's metadata lives: the well-known prefix, then the resource's path. */
export function resourceMetadataUrl(resource: string): string {
  const url = new URL(resource);
  const path = url.pathname === '/' ? '' : url.pathname.replace(/\/+$/, '');
  return `${url.origin}/.well-known/oauth-protected-resource${path}`;
}

/** The 401 an MCP client reads to start sign-in (MCP authorization spec, RFC 9728 §5.1). */
export function unauthorizedResponse(resource: string, error: 'login_required' | 'invalid_token' = 'login_required'): Response {
  return new Response(JSON.stringify({ error }), {
    status: 401,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'www-authenticate': `Bearer resource_metadata="${resourceMetadataUrl(resource)}"${error === 'invalid_token' ? ', error="invalid_token"' : ''}`,
    },
  });
}

/** The bearer token from an Authorization header, or ''. */
export function bearerToken(header: string | null | undefined): string {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header ?? '');
  return match ? match[1] : '';
}

/**
 * A same-origin path to return to after sign-in (the consent page with its
 * authorization_id), or null. Refuses anything that could leave the site:
 * absolute URLs, protocol-relative `//host`, backslashes, control characters.
 */
export function safeNextPath(raw: string | null | undefined): string | null {
  if (!raw || raw.length > 2048) return null;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return null;
  for (const ch of raw) {
    const code = ch.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) return null;
  }
  return raw;
}
