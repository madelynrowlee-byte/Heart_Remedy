import { getSettings, publicProfile } from "@/lib/store";
import { buildVCard } from "@/lib/vcard";

export const runtime = "nodejs";

export async function GET() {
  const settings = await getSettings();
  const profile = await publicProfile();
  const card = buildVCard({ ...settings, phone: profile.phone, email: profile.email });
  return new Response(card, {
    headers: {
      "Content-Type": "text/vcard; charset=utf-8",
      "Content-Disposition": `attachment; filename="Madelyn-Rowley-Heart-Remedy.vcf"`,
    },
  });
}
