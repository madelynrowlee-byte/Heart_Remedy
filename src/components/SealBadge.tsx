export function SealBadge({ src, size = 132 }: { src?: string; size?: number }) {
  return (
    <img
      src={src || "/seal.svg"}
      alt="Official Emotion Code Practitioner seal"
      width={size}
      height={size}
      className="rounded-full bg-white/70 object-contain shadow-[0_10px_30px_rgba(138,106,50,0.16)]"
    />
  );
}
