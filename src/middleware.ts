import { NextResponse, type NextRequest } from "next/server";

const LOCALE_HEADER = "x-clasp-locale";

// Forwards ?lang to the root layout so the server HTML ships the right <html lang>.
export function middleware(request: NextRequest) {
  const lang = request.nextUrl.searchParams.get("lang");
  const headers = new Headers(request.headers);
  if (lang === "en" || lang === "fr") headers.set(LOCALE_HEADER, lang);
  else headers.delete(LOCALE_HEADER);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // Pages only: no API routes, build assets or files with an extension.
  matcher: ["/((?!api/|_next/|.*\\.[^/]+$).*)"],
};
