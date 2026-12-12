import { useEffect, useMemo, useState } from "react";


type AvatarInitialsProps = {
  name?: string | null;
  imageUrl?: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
};


export default function AvatarInitials({
  name,
  imageUrl,
  size = "md",
  className = "",
}: AvatarInitialsProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const initials = getInitials(name);
  const sizeClass =
    size === "sm"
      ? "h-8 w-8 text-xs"
      : size === "lg"
        ? "h-16 w-16 text-xl"
        : "h-10 w-10 text-sm";
  const resolvedImageUrl = useMemo(
    () => resolveImageUrl(imageUrl),
    [imageUrl],
  );

  useEffect(() => {
    setImageFailed(false);
  }, [resolvedImageUrl]);

  return (
    <span
      className={`${sizeClass} ${className} inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#A93226] font-semibold text-[#E8B96A] ring-1 ring-[#E8B96A]/30`}
    >
      {resolvedImageUrl && !imageFailed ? (
        <img
          alt={name ? `${name} profile` : "Profile image"}
          className="h-full w-full object-cover"
          src={resolvedImageUrl}
          onError={() => setImageFailed(true)}
        />
      ) : (
        initials
      )}
    </span>
  );
}


function getInitials(name?: string | null) {
  if (!name?.trim()) {
    return "IB";
  }
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function resolveImageUrl(imageUrl?: string | null): string | null {
  if (!imageUrl) {
    return null;
  }
  if (/^https?:\/\//i.test(imageUrl)) {
    return imageUrl;
  }
  const apiBaseUrl =
    import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";
  const normalizedBase = apiBaseUrl.endsWith("/")
    ? apiBaseUrl.slice(0, -1)
    : apiBaseUrl;
  const normalizedPath = imageUrl.startsWith("/") ? imageUrl : `/${imageUrl}`;
  return `${normalizedBase}${normalizedPath}`;
}
