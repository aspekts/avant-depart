import ContinuiteWorkspace from "@/components/ContinuiteWorkspace";

export const metadata = { title: "Clasp · Brévane · Démo" };

export default async function TableauPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string | string[] }>;
}) {
  const { lang } = await searchParams;
  return <ContinuiteWorkspace initialLocale={lang === "en" || lang === "fr" ? lang : undefined} />;
}
