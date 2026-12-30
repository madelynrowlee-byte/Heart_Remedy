export function SealBadge({ src, size = 132 }: { src?: string; size?: number }) {
  const sealSrc = !src || src === "/seal.svg" ? "/seal/official-seal.png" : src;
  return (
    <img
      src={sealSrc}
      alt="Official Emotion Code Practitioner seal"
      width={size}
      height={size}
      className="object-contain drop-shadow-[0_10px_25px_rgba(138,106,50,0.18)]"
    />
  );
}
