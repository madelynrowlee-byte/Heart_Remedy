import { getSettings } from "@/lib/store";
import { buildVCard } from "@/lib/vcard";

export const runtime = "nodejs";

export async function GET() {
  const settings = getSettings();
  const card = buildVCard(settings);
  return new Response(card, {
    headers: {
      "Content-Type": "text/vcard; charset=utf-8",
      "Content-Disposition": `attachment; filename="Madelyn-Rowley-Heart-Remedy.vcf"`,
    },
  });
}
