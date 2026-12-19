import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

import { supabaseEnv } from "./env";

const LOGIN_PATH = "/login";

/**
 * Refresh the Supabase session cookies on every request and send visitors who
 * are not signed in to the login screen. Pages check the user again on the
 * server; this is the first, optimistic gate.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, key } = supabaseEnv();

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        // Responses that set auth cookies must never be cached and served to someone else.
        Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
      },
    },
  });

  // Nothing may run between creating the client and getClaims(): it refreshes the session.
  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims;
  const onLogin = request.nextUrl.pathname === LOGIN_PATH;

  // An address a page calls in the background answers 401 itself; a redirect would hand it the login page.
  if (request.nextUrl.pathname.startsWith("/api/")) return response;
  if (!signedIn && !onLogin) return redirectKeepingCookies(request, response, LOGIN_PATH);
  if (signedIn && onLogin) return redirectKeepingCookies(request, response, "/");
  return response;
}

function redirectKeepingCookies(request: NextRequest, from: NextResponse, pathname: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  const redirect = NextResponse.redirect(url);
  from.cookies.getAll().forEach((c) => redirect.cookies.set(c));
  for (const name of ["cache-control", "expires", "pragma"]) {
    const v = from.headers.get(name);
    if (v) redirect.headers.set(name, v);
  }
  return redirect;
}
