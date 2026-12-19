import { redirect } from "next/navigation";
import { ClaspLanding } from "@/components/ClaspLanding";

type Query = Record<string, string | string[] | undefined>;

export default async function HomePage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  // Shared links issued before Clasp had a landing page still open the live case.
  if (query.s !== undefined || query.case !== undefined) {
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries(query)) {
      if (value === undefined) continue;
      for (const item of Array.isArray(value) ? value : [value]) params.append(name, item);
    }
    redirect(`/tableau?${params}`);
  }

  const locale = query.lang === "fr" || query.lang === "en" ? query.lang : undefined;
  const resume = typeof query.resume === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(query.resume)
    ? query.resume : undefined;
  return <ClaspLanding initialLocale={locale} resume={resume} />;
}
