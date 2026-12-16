import type { JSX } from "preact";

export interface ImageProps extends JSX.HTMLAttributes<HTMLImageElement> {
  src: string; srcSet?: string; alt: string; priority?: boolean;
  width?: number | string; height?: number | string; sizes?: string;
  loading?: "eager" | "lazy"; decoding?: "async" | "sync" | "auto";
}

export function Image({
  priority = false,
  loading, decoding = "async",
  ...props
}: ImageProps) {
  return (
    <img
      {...props}
      loading={priority ? "eager" : (loading ?? "lazy")}
      decoding={decoding}
    />
  );
}
