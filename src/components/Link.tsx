import { Link as WouterLink } from "wouter-preact";
const prefetched = new Set<string>();

export function Link({
  href, prefetch = true,
  onMouseEnter, ...props
}: any) {
  const handleMouseEnter = (e: any) => {
    if (prefetch && typeof href === "string"
      && href.startsWith("/") && !prefetched.has(href)
    ) {
      prefetched.add(href);
      fetch(href, { method: "HEAD" }).catch(() => {});
    }

    onMouseEnter?.(e);
  };

  return <WouterLink href={href}
    onMouseEnter={handleMouseEnter}
    {...props}
  />;
}
