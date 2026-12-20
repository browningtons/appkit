import { describe, expect, it } from 'vitest';
import { bearerToken, protectedResourceMetadata, resourceMetadataUrl, safeNextPath, supabaseIssuer, unauthorizedResponse } from './index';

describe('MCP sign-in helpers (Supabase OAuth 2.1 server)', () => {
  it('names Supabase Auth as the one authorization server for the resource', () => {
    expect(supabaseIssuer('https://abc.supabase.co/')).toBe('https://abc.supabase.co/auth/v1');
    expect(protectedResourceMetadata({ resource: 'https://app.test/api/mcp', supabaseUrl: 'https://abc.supabase.co', resourceName: 'App' })).toEqual({
      resource: 'https://app.test/api/mcp',
      authorization_servers: ['https://abc.supabase.co/auth/v1'],
      bearer_methods_supported: ['header'],
      resource_name: 'App',
    });
  });

  it('puts the metadata under the well-known prefix, then the resource path', () => {
    expect(resourceMetadataUrl('https://app.test/api/mcp')).toBe('https://app.test/.well-known/oauth-protected-resource/api/mcp');
    expect(resourceMetadataUrl('https://app.test/')).toBe('https://app.test/.well-known/oauth-protected-resource');
  });

  it('answers 401 with a pointer clients follow to sign in', async () => {
    const res = unauthorizedResponse('https://app.test/api/mcp');
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toBe('Bearer resource_metadata="https://app.test/.well-known/oauth-protected-resource/api/mcp"');
    expect(unauthorizedResponse('https://app.test/api/mcp', 'invalid_token').headers.get('www-authenticate')).toContain('error="invalid_token"');
  });

  it('reads only a well-formed bearer token', () => {
    expect(bearerToken('Bearer abc.def')).toBe('abc.def');
    expect(bearerToken('bearer   xyz ')).toBe('xyz');
    expect(bearerToken('Basic abc')).toBe('');
    expect(bearerToken('Bearer a b')).toBe('');
    expect(bearerToken(null)).toBe('');
  });

  it('only returns to a path on this site', () => {
    expect(safeNextPath('/oauth/consent?authorization_id=abc')).toBe('/oauth/consent?authorization_id=abc');
    for (const bad of ['https://evil.test/', '//evil.test/x', '/\\evil.test', 'oauth/consent', '/a\nb', '', null]) {
      expect(safeNextPath(bad)).toBeNull();
    }
  });
});
