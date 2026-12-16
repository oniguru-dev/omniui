import { Link as WouterLink } from "wouter-preact";
import { pages } from "virtual:routes";

const prefetched = new Set<string>();

export function Link({
  href, prefetch = true,
  onMouseEnter, ...props
}: any) {
  const handleMouseEnter = (e: any) => {
    if (prefetch && typeof href === "string"
      && href.startsWith("/") && !prefetched.has(href)
    ) {
      const loader = (pages as Record<string,
        (() => Promise<any>) | undefined>)[href];
      loader?.().catch(() => {});
    }

    onMouseEnter?.(e);
  };

  return <WouterLink href={href}
    onMouseEnter={handleMouseEnter}
    {...props}
  />;
}
