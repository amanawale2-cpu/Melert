import type { APIRoute } from 'astro';

export const prerender = false;

/**
 * Step 1 of CMS login: send the editor to GitHub to approve access.
 * Needs GITHUB_OAUTH_CLIENT_ID in Vercel env vars (see docs/CMS-GUIDE.md).
 */
export const GET: APIRoute = ({ url, cookies, redirect }) => {
  const clientId = process.env.GITHUB_OAUTH_CLIENT_ID;
  if (!clientId) return new Response('CMS login is not configured: missing GITHUB_OAUTH_CLIENT_ID.', { status: 500 });

  const state = crypto.randomUUID();
  cookies.set('cms_oauth_state', state, { httpOnly: true, secure: true, sameSite: 'lax', path: '/api', maxAge: 600 });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${url.origin}/api/callback`,
    scope: url.searchParams.get('scope') || 'repo,user',
    state,
  });
  return redirect(`https://github.com/login/oauth/authorize?${params}`, 302);
};
